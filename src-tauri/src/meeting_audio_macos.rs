use super::{coreaudio as audio, probe, wav::ChunkWriter};
use objc2::{
    msg_send,
    rc::{autoreleasepool, Allocated, Retained},
    runtime::{AnyClass, AnyObject},
};
use objc2_foundation::{ns_string, NSArray, NSDictionary, NSNumber, NSString};
use serde_json::Value;
use std::{
    cell::UnsafeCell,
    ffi::c_void,
    path::Path,
    ptr::null_mut,
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        Once,
    },
    time::{Duration, Instant},
};

/// Marks LocalFlow's own private recording device, which must not show up as a choice.
pub const DEVICE_PREFIX: &str = "localflow-meeting-";

#[repr(C)]
#[derive(Default)]
struct Timebase {
    numerator: u32,
    denominator: u32,
}
extern "C" {
    fn mach_absolute_time() -> u64;
    fn mach_continuous_time() -> u64;
    fn mach_timebase_info(info: *mut Timebase) -> i32;
}

fn ticks_to_100ns(ticks: u64) -> u64 {
    let mut base = Timebase::default();
    unsafe { mach_timebase_info(&mut base) };
    (u128::from(ticks) * u128::from(base.numerator) / u128::from(base.denominator.max(1)) / 100) as u64
}

/// The meeting clock also counts while the Mac sleeps, like the one on Windows.
pub fn now() -> Result<u64, String> {
    Ok(ticks_to_100ns(unsafe { mach_continuous_time() }))
}
fn slept() -> u64 {
    unsafe { mach_continuous_time().saturating_sub(mach_absolute_time()) }
}

/// Audio from the real-time callback, which may neither wait nor allocate, to the recorder thread.
/// It holds more than ten seconds, so a slow disk does not drop audio.
struct Ring {
    samples: Box<[UnsafeCell<f32>]>,
    packets: Box<[UnsafeCell<(u64, usize)>]>,
    channels: usize,
    sample_end: UnsafeCell<usize>,
    sample_read: AtomicUsize,
    written: AtomicUsize,
    read: AtomicUsize,
}
// One callback writes and one recorder thread reads; the atomics hand each part over.
unsafe impl Send for Ring {}
unsafe impl Sync for Ring {}

impl Ring {
    fn new(channels: usize) -> Self {
        Self {
            samples: (0..1 << 20).map(|_| UnsafeCell::new(0.0)).collect(),
            packets: (0..1 << 13).map(|_| UnsafeCell::new((0, 0))).collect(),
            channels,
            sample_end: UnsafeCell::new(0),
            sample_read: AtomicUsize::new(0),
            written: AtomicUsize::new(0),
            read: AtomicUsize::new(0),
        }
    }

    /// `input` is interleaved with `stride` channels; the first one or two of them are kept.
    unsafe fn push(&self, time: u64, input: &[f32], stride: usize) {
        let (count, end) = (input.len() / stride * self.channels, *self.sample_end.get());
        let written = self.written.load(Ordering::Relaxed);
        // A full ring loses this packet, which the recorder reports as a gap.
        if end + count - self.sample_read.load(Ordering::Acquire) > self.samples.len()
            || written - self.read.load(Ordering::Acquire) == self.packets.len()
        {
            return;
        }
        let mut position = end;
        for frame in input.chunks_exact(stride) {
            let (left, right) = (frame[0], frame[stride.min(2) - 1]);
            let values = if self.channels == 1 { [(left + right) / 2.0, 0.0] } else { [left, right] };
            for value in &values[..self.channels] {
                *self.samples[position % self.samples.len()].get() = *value;
                position += 1;
            }
        }
        *self.sample_end.get() = position;
        *self.packets[written % self.packets.len()].get() = (time, position);
        self.written.store(written + 1, Ordering::Release);
    }

    fn pop(&self, output: &mut Vec<f32>) -> Option<u64> {
        let read = self.read.load(Ordering::Relaxed);
        if read == self.written.load(Ordering::Acquire) {
            return None;
        }
        let (time, end) = unsafe { *self.packets[read % self.packets.len()].get() };
        output.clear();
        output.extend(
            (self.sample_read.load(Ordering::Relaxed)..end)
                .map(|index| unsafe { *self.samples[index % self.samples.len()].get() }),
        );
        self.sample_read.store(end, Ordering::Release);
        self.read.store(read + 1, Ordering::Release);
        Some(time)
    }
}

unsafe extern "C" fn receive(
    _: audio::ObjectId,
    _: *const audio::TimeStamp,
    input: *const audio::BufferList,
    time: *const audio::TimeStamp,
    _: *mut c_void,
    _: *const audio::TimeStamp,
    ring: *mut c_void,
) -> i32 {
    let (input, time) = (&*input, &*time);
    let buffer = &input.first;
    if input.count > 0 && !buffer.data.is_null() && buffer.channels > 0 && time.flags & audio::HOST_TIME_VALID != 0 {
        let samples = std::slice::from_raw_parts(buffer.data, buffer.bytes as usize / 4);
        (*ring.cast::<Ring>()).push(time.host_time + slept(), samples, buffer.channels as usize);
    }
    0
}

/// Windowed-sinc filter that changes the sample rate by an exact ratio.
struct Resampler {
    channels: usize,
    up: usize,
    down: usize,
    half: usize,
    taps: Vec<f32>,
    history: Vec<f32>,
    phase: usize,
}
impl Resampler {
    fn new(from: u32, to: u32, channels: usize) -> Self {
        let gcd = |mut a: u32, mut b: u32| {
            while b > 0 {
                (a, b) = (b, a % b);
            }
            a
        };
        let divisor = gcd(from, to);
        let (up, down) = ((to / divisor) as usize, (from / divisor) as usize);
        let ratio = (up as f64 / down as f64).min(1.0);
        let half = (16.0 / ratio).ceil() as usize;
        let mut taps = Vec::with_capacity(up * half * 2);
        for phase in 0..up {
            let row: Vec<f64> = (0..half * 2)
                .map(|tap| {
                    let x = tap as f64 - (half - 1) as f64 - phase as f64 / up as f64;
                    let angle = std::f64::consts::PI * x * ratio * 0.94;
                    let sinc = if angle.abs() < 1e-9 { 1.0 } else { angle.sin() / angle };
                    sinc * (std::f64::consts::FRAC_PI_2 * x / half as f64).cos().powi(2)
                })
                .collect();
            let gain: f64 = row.iter().sum();
            taps.extend(row.into_iter().map(|tap| (tap / gain) as f32));
        }
        Self { channels, up, down, half, taps, history: vec![0.0; (half - 1) * channels], phase: 0 }
    }

    /// Appends the new samples to `output` and returns the time of the first one,
    /// in input frames relative to the start of `input`.
    fn process(&mut self, input: &[f32], output: &mut Vec<f32>) -> f64 {
        let (channels, width) = (self.channels, self.half * 2);
        let before = self.history.len() / channels;
        let start = (self.half - 1) as f64 + self.phase as f64 / self.up as f64 - before as f64;
        self.history.extend_from_slice(input);
        let frames = self.history.len() / channels;
        let mut base = 0;
        while base + width <= frames {
            let taps = &self.taps[self.phase * width..][..width];
            for channel in 0..channels {
                output.push(taps.iter().enumerate().map(|(i, tap)| tap * self.history[(base + i) * channels + channel]).sum());
            }
            self.phase += self.down;
            base += self.phase / self.up;
            self.phase %= self.up;
        }
        self.history.drain(..base.min(frames) * channels);
        start
    }
}

type CreateTap = unsafe extern "C" fn(*const AnyObject, *mut audio::ObjectId) -> i32;
type DestroyTap = unsafe extern "C" fn(audio::ObjectId) -> i32;
fn tap_functions() -> Option<(CreateTap, DestroyTap)> {
    unsafe {
        Some((
            std::mem::transmute::<*mut c_void, CreateTap>(audio::symbol(None, c"AudioHardwareCreateProcessTap")?),
            std::mem::transmute::<*mut c_void, DestroyTap>(audio::symbol(None, c"AudioHardwareDestroyProcessTap")?),
        ))
    }
}

pub fn tap_support() -> Result<(), String> {
    #[repr(C)]
    struct Version(isize, isize, isize);
    unsafe impl objc2::Encode for Version {
        const ENCODING: objc2::Encoding = objc2::Encoding::Struct("?", &[isize::ENCODING, isize::ENCODING, isize::ENCODING]);
    }
    let info = objc2_foundation::NSProcessInfo::processInfo();
    let supported: bool = unsafe { msg_send![&info, isOperatingSystemAtLeastVersion: Version(14, 4, 0)] };
    if supported && tap_functions().is_some() && AnyClass::get(c"CATapDescription").is_some() {
        return Ok(());
    }
    Err("Recording the other participants needs macOS 14.4 or later. Your microphone is recorded.".into())
}

/// A private tap on the audio other applications play. It neither mutes nor changes what the user hears.
struct Tap {
    id: audio::ObjectId,
    description: Retained<AnyObject>,
    processes: Vec<audio::ObjectId>,
    destroy: DestroyTap,
}
impl Tap {
    fn numbers(processes: &[audio::ObjectId]) -> Retained<NSArray<NSNumber>> {
        NSArray::from_retained_slice(&processes.iter().map(|id| NSNumber::new_u32(*id)).collect::<Vec<_>>())
    }

    fn open(application: Option<u32>) -> Result<Self, String> {
        tap_support()?;
        let (create, destroy) = tap_functions().ok_or("Audio of other applications is unavailable.")?;
        let class = AnyClass::get(c"CATapDescription").ok_or("Audio of other applications is unavailable.")?;
        // The list may be empty: an application joins the tap as soon as it opens its audio.
        let processes = probe::tapped_processes(application);
        let numbers = Self::numbers(&processes);
        let description: Retained<AnyObject> = unsafe {
            let empty: Allocated<AnyObject> = msg_send![class, alloc];
            if application.is_some() {
                msg_send![empty, initStereoMixdownOfProcesses: &*numbers]
            } else {
                msg_send![empty, initStereoGlobalTapButExcludeProcesses: &*numbers]
            }
        };
        let mut id = 0;
        unsafe {
            let _: () = msg_send![&description, setPrivate: true];
            let _: () = msg_send![&description, setName: ns_string!("LocalFlow meeting")];
            audio::check(create(&*description, &mut id), "macOS could not open the audio of the call")?;
        }
        Ok(Self { id, description, processes, destroy })
    }

    /// Applications start and replace their audio helpers during a call.
    fn update(&mut self, application: Option<u32>) {
        let processes = probe::tapped_processes(application);
        if processes == self.processes {
            return;
        }
        let _: () = unsafe { msg_send![&self.description, setProcesses: &*Self::numbers(&processes)] };
        // A process that ended in between is refused; the next check tries the new list.
        if audio::set_object(self.id, audio::TAP_DESCRIPTION, &self.description) == 0 {
            self.processes = processes;
        }
    }

    /// The tap is read through a private device that contains nothing else, so its clock keeps
    /// running with silence and does not depend on the user's speakers.
    fn device(&self) -> Result<audio::ObjectId, String> {
        let uid: Retained<NSString> = unsafe {
            let uuid: Retained<AnyObject> = msg_send![&self.description, UUID];
            msg_send![&uuid, UUIDString]
        };
        let (yes, name) = (NSNumber::new_i32(1), ns_string!("LocalFlow meeting"));
        let device = NSString::from_str(&format!("{DEVICE_PREFIX}{uid}"));
        let tap = NSDictionary::<NSString, AnyObject>::from_slices(&[ns_string!("uid"), ns_string!("drift")], &[&uid, &yes]);
        let taps = NSArray::from_slice(&[&*tap]);
        let description = NSDictionary::<NSString, AnyObject>::from_slices(
            &[ns_string!("name"), ns_string!("uid"), ns_string!("private"), ns_string!("taps")],
            &[name, &device, &yes, &taps],
        );
        let mut id = 0;
        audio::check(
            unsafe { audio::AudioHardwareCreateAggregateDevice((&*description as *const NSDictionary<NSString, AnyObject>).cast(), &mut id) },
            "macOS could not record the audio of the call",
        )?;
        Ok(id)
    }
}
impl Drop for Tap {
    fn drop(&mut self) {
        unsafe { (self.destroy)(self.id) };
    }
}

// Set by Core Audio when devices or audio processes change, so the recorder reacts at once.
static CHANGED: AtomicBool = AtomicBool::new(false);
unsafe extern "C" fn on_change(_: audio::ObjectId, _: u32, _: *const audio::Address, _: *mut c_void) -> i32 {
    CHANGED.store(true, Ordering::Relaxed);
    0
}
pub fn changed() -> bool {
    CHANGED.swap(false, Ordering::Relaxed)
}

/// The chosen microphone, or the default one while it is not connected.
fn microphone(config: &Value) -> Option<audio::ObjectId> {
    config["microphoneDeviceId"]
        .as_str()
        .and_then(|id| {
            audio::list::<audio::ObjectId>(audio::SYSTEM, audio::DEVICES, audio::GLOBAL)
                .into_iter()
                .find(|device| audio::text(*device, audio::DEVICE_UID).as_deref() == Some(id))
        })
        .or_else(|| audio::get::<audio::ObjectId>(audio::SYSTEM, audio::DEFAULT_INPUT))
        .filter(|device| *device != 0)
}

fn application(config: &Value) -> Option<u32> {
    (config["loopbackMode"] != "system").then(|| config["processId"].as_u64().unwrap_or(0) as u32)
}

pub struct Stream {
    pub device_id: Option<String>,
    pub echo_cancellation: &'static str,
    pub writer: ChunkWriter,
    source: &'static str,
    device: audio::ObjectId,
    device_rate: f64,
    callback: *mut c_void,
    tap: Option<Tap>,
    ring: Box<Ring>,
    resampler: Option<Resampler>,
    received: Instant,
    slept: u64,
}

impl Stream {
    pub fn open(config: &Value, directory: &Path, source: &'static str) -> Result<Self, String> {
        static LISTEN: Once = Once::new();
        LISTEN.call_once(|| {
            for selector in [audio::DEVICES, audio::DEFAULT_INPUT, audio::PROCESSES] {
                audio::listen(selector, on_change);
            }
        });
        autoreleasepool(|_| {
            let is_microphone = source == "microphone";
            let (tap, device) = if is_microphone {
                probe::microphone_allowed()?;
                (None, microphone(config).ok_or("No microphone is connected.")?)
            } else {
                tap_support()?;
                probe::system_audio_allowed()?;
                let tap = Tap::open(application(config))?;
                let device = tap.device()?;
                (Some(tap), device)
            };
            let (channels, limit) = if is_microphone { (1, 16000) } else { (2, 48000) };
            let device_rate = audio::get::<f64>(device, audio::SAMPLE_RATE).unwrap_or(0.0);
            let input = device_rate.round() as u32;
            let rate = if is_microphone { limit } else { input.min(limit) };
            let mut stream = Self {
                device_id: tap.is_none().then(|| audio::text(device, audio::DEVICE_UID)).flatten(),
                // macOS lowers the volume of the call when its voice processing is on, so it stays off.
                echo_cancellation: if is_microphone { "unavailable" } else { "not-applicable" },
                writer: ChunkWriter::new(directory, config["sessionId"].as_str().unwrap_or_default(), source, rate, channels),
                source,
                device,
                device_rate,
                callback: null_mut(),
                tap,
                ring: Box::new(Ring::new(usize::from(channels))),
                resampler: (input != rate && input > 0).then(|| Resampler::new(input, rate, usize::from(channels))),
                received: Instant::now(),
                slept: slept(),
            };
            if !(8000..=768_000).contains(&input) {
                return Err(format!("The {source} device reports no usable sample rate."));
            }
            let ring: *const Ring = &*stream.ring;
            audio::check(
                unsafe { audio::AudioDeviceCreateIOProcID(device, receive, ring.cast_mut().cast(), &mut stream.callback) },
                &format!("Cannot open {source}"),
            )?;
            Ok(stream)
        })
    }

    pub fn start(&mut self) -> Result<(), String> {
        self.received = Instant::now();
        self.slept = slept();
        audio::check(unsafe { audio::AudioDeviceStart(self.device, self.callback) }, &format!("Cannot start {}", self.source))
    }
    pub fn stop(&self) -> Result<(), String> {
        // A device that was unplugged cannot be stopped any more; its audio is already here.
        if audio::get::<u32>(self.device, audio::DEVICE_ALIVE).unwrap_or(0) == 0 {
            return Ok(());
        }
        audio::check(unsafe { audio::AudioDeviceStop(self.device, self.callback) }, &format!("Cannot stop {}", self.source))
    }
    pub fn reset(&self) -> Result<(), String> {
        let mut discarded = Vec::new();
        while self.ring.pop(&mut discarded).is_some() {}
        Ok(())
    }

    /// Why this stream has to be opened again, if it has to.
    pub fn outdated(&mut self, config: &Value) -> Option<&'static str> {
        autoreleasepool(|_| {
            if ticks_to_100ns(slept().saturating_sub(self.slept)) > 5_000_000 {
                return Some("sleep");
            }
            if let Some(tap) = &mut self.tap {
                tap.update(application(config));
                if probe::system_audio_allowed().is_err() {
                    return Some("permission-changed");
                }
            } else if microphone(config).is_some_and(|device| device != self.device) {
                return Some("default-device-changed");
            }
            let changed = audio::get::<f64>(self.device, audio::SAMPLE_RATE).is_some_and(|rate| rate != self.device_rate);
            changed.then_some("format-changed")
        })
    }

    pub fn drain(&mut self, origin: u64, muted: bool) -> Result<Vec<Value>, String> {
        let (mut events, mut input, mut output, mut bytes) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        while let Some(time) = self.ring.pop(&mut input) {
            self.received = Instant::now();
            let mut start_ms = ticks_to_100ns(time).saturating_sub(origin) as f64 / 10_000.0;
            let samples = match &mut self.resampler {
                Some(resampler) => {
                    output.clear();
                    start_ms += resampler.process(&input, &mut output) * 1000.0 / self.device_rate;
                    &output
                }
                None => &input,
            };
            if samples.is_empty() {
                continue;
            }
            bytes.clear();
            for sample in samples {
                let value = if muted { 0 } else { (sample * 32767.0).round() as i16 };
                bytes.extend_from_slice(&value.to_le_bytes());
            }
            events.extend(self.writer.packet(&bytes, start_ms.max(0.0), false, false)?);
        }
        // Silence arrives as zeros, so no packets at all means that the device stopped.
        if self.received.elapsed() > Duration::from_secs(5) {
            return Err(format!("The {} device stopped delivering audio.", self.source));
        }
        Ok(events)
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        unsafe {
            if !self.callback.is_null() {
                audio::AudioDeviceStop(self.device, self.callback);
                audio::AudioDeviceDestroyIOProcID(self.device, self.callback);
            }
            if self.tap.is_some() {
                audio::AudioHardwareDestroyAggregateDevice(self.device);
            }
        }
    }
}

pub fn wait(_: &[Option<Stream>; 2]) {
    std::thread::sleep(Duration::from_millis(20));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resampling_keeps_pitch_level_and_time() {
        for (from, to) in [(48000, 16000), (44100, 16000), (24000, 16000), (8000, 16000), (96000, 48000)] {
            let mut resampler = Resampler::new(from, to, 1);
            let input: Vec<f32> = (0..from).map(|i| (i as f32 * 440.0 * std::f32::consts::TAU / from as f32).sin()).collect();
            let (mut output, mut frames) = (Vec::new(), 0);
            for packet in input.chunks(512) {
                let expected = output.len() as f64 / f64::from(to);
                let start = resampler.process(packet, &mut output);
                // The reported time continues exactly where the previous packet ended.
                assert!((expected - (f64::from(frames) + start) / f64::from(from)).abs() < 1e-9);
                frames += packet.len() as u32;
            }
            assert!(output.len() as u32 > to * 99 / 100);
            for (i, value) in output.iter().enumerate().skip(100) {
                let expected = (i as f32 * 440.0 * std::f32::consts::TAU / to as f32).sin();
                assert!((value - expected).abs() < 0.01, "{from} to {to}: {value} instead of {expected}");
            }
        }
    }

    #[test]
    fn resampling_removes_what_the_lower_rate_cannot_hold() {
        let mut resampler = Resampler::new(48000, 16000, 1);
        let input: Vec<f32> = (0..48000).map(|i| (i as f32 * 11000.0 * std::f32::consts::TAU / 48000.0).sin()).collect();
        let mut output = Vec::new();
        resampler.process(&input, &mut output);
        assert!(output[100..].iter().all(|value| value.abs() < 0.01));
    }

    #[test]
    fn ring_keeps_order_mixes_channels_and_survives_overflow() {
        let ring = Ring::new(1);
        unsafe { ring.push(7, &[0.2, 0.4, 9.0, 1.0, 0.0, 9.0], 3) };
        let mut output = Vec::new();
        assert_eq!(ring.pop(&mut output), Some(7));
        assert!((output[0] - 0.3).abs() < 1e-6 && (output[1] - 0.5).abs() < 1e-6 && output.len() == 2);
        let packet = vec![0.5; 1 << 12];
        for time in 0..300 {
            unsafe { ring.push(time, &packet, 1) };
        }
        let times: Vec<_> = std::iter::from_fn(|| ring.pop(&mut output)).collect();
        assert_eq!(times, (0..256).collect::<Vec<_>>());
    }
}
