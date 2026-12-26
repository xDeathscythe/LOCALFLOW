use super::{calls, coreaudio as audio};
use objc2::{
    msg_send,
    rc::{autoreleasepool, Retained},
    runtime::{AnyClass, AnyObject, Bool},
};
use objc2_foundation::{ns_string, NSString};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    ffi::c_void,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::Duration,
};

pub fn init() -> Result<(), String> {
    Ok(())
}

// Their classes are looked up by name; linking the frameworks makes sure that they are loaded.
#[link(name = "AVFoundation", kind = "framework")]
#[link(name = "AppKit", kind = "framework")]
extern "C" {}

pub fn process_path(pid: u32) -> Option<String> {
    let mut path = [0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    let size = unsafe { libc::proc_pidpath(pid as i32, path.as_mut_ptr().cast(), path.len() as u32) };
    (size > 0).then(|| String::from_utf8_lossy(&path[..size as usize]).into_owned())
}

/// The selected application, to notice when it quits.
pub struct Process(u32, String);
impl Process {
    pub fn open(pid: u32) -> Option<Self> {
        Some(Self(pid, process_path(pid)?))
    }
    pub fn ended(&self) -> bool {
        process_path(self.0).as_ref() != Some(&self.1)
    }
}

fn parent(pid: u32) -> Option<u32> {
    let mut info: libc::proc_bsdinfo = unsafe { std::mem::zeroed() };
    let size = size_of_val(&info) as i32;
    let read = unsafe {
        libc::proc_pidinfo(pid as i32, libc::PROC_PIDTBSDINFO, 0, (&mut info as *mut libc::proc_bsdinfo).cast(), size)
    };
    (read == size && info.pbi_ppid > 1).then_some(info.pbi_ppid)
}

/// The application macOS holds responsible for a process, as in its privacy questions.
/// Safari and other WebKit applications play audio from a system service that has no parent.
fn responsible(pid: u32) -> u32 {
    let Some(function) = audio::symbol(None, c"responsibility_get_pid_responsible_for_pid") else {
        return pid;
    };
    let function: unsafe extern "C" fn(i32) -> i32 = unsafe { std::mem::transmute(function) };
    u32::try_from(unsafe { function(pid as i32) }).ok().filter(|pid| *pid > 0).unwrap_or(pid)
}

/// The outermost application a path belongs to: helpers live inside the bundle of their application.
fn bundle(path: &str) -> Option<&str> {
    path.find(".app/").map(|end| &path[..end + 4])
}

fn application_pid(audio_pid: u32) -> u32 {
    let path = |pid| process_path(pid).unwrap_or_default();
    let mut pid = audio_pid;
    if bundle(&path(pid)).is_none() {
        pid = responsible(pid);
    }
    let own = path(pid);
    let Some(own) = bundle(&own) else {
        return audio_pid;
    };
    while let Some(parent) = parent(pid).filter(|parent| bundle(&path(*parent)) == Some(own)) {
        pid = parent;
    }
    if path(pid).starts_with(&format!("{own}/Contents/MacOS/")) {
        return pid;
    }
    // A helper started by the system instead of by its application, as in Microsoft Teams.
    running_application(own).unwrap_or(pid)
}

fn running_application(bundle: &str) -> Option<u32> {
    unsafe {
        let workspace: Retained<AnyObject> = msg_send![AnyClass::get(c"NSWorkspace")?, sharedWorkspace];
        let applications: Retained<objc2_foundation::NSArray> = msg_send![&workspace, runningApplications];
        applications.iter().find_map(|application| {
            let url: Option<Retained<AnyObject>> = msg_send![&application, bundleURL];
            let path: Option<Retained<NSString>> = msg_send![&url?, path];
            let pid: i32 = msg_send![&application, processIdentifier];
            (path?.to_string() == bundle).then(|| u32::try_from(pid).ok())?
        })
    }
}

struct Application {
    name: String,
    bundle_id: Option<String>,
}

/// None for system services without a user interface, such as the listener for "Hey Siri".
fn application(pid: u32) -> Option<Application> {
    let path = process_path(pid)?;
    // FaceTime and iPhone calls are played by a system service.
    if path.ends_with("/avconferenced") {
        return Some(Application { name: "FaceTime".into(), bundle_id: Some("com.apple.FaceTime".into()) });
    }
    // Control Center, Siri and the like are not where a meeting takes place.
    let folder = bundle(&path).filter(|folder| !folder.starts_with("/System/Library/CoreServices/"))?;
    let (name, bundle_id) = unsafe {
        let running: Option<Retained<AnyObject>> =
            msg_send![AnyClass::get(c"NSRunningApplication")?, runningApplicationWithProcessIdentifier: pid as i32];
        match running {
            Some(running) => {
                let name: Option<Retained<NSString>> = msg_send![&running, localizedName];
                let bundle_id: Option<Retained<NSString>> = msg_send![&running, bundleIdentifier];
                (name.map(|v| v.to_string()), bundle_id.map(|v| v.to_string()))
            }
            None => (None, None),
        }
    };
    let file = folder.rsplit('/').next().unwrap_or(folder).trim_end_matches(".app");
    Some(Application { name: name.unwrap_or_else(|| file.to_owned()), bundle_id })
}

fn own_process(pid: u32) -> bool {
    let own = std::process::id();
    let mut ancestor = Some(pid);
    for _ in 0..64 {
        match ancestor {
            Some(pid) if pid == own => return true,
            Some(pid) => ancestor = parent(pid),
            None => break,
        }
    }
    responsible(pid) == own
}

fn processes() -> Vec<(audio::ObjectId, u32)> {
    audio::list::<audio::ObjectId>(audio::SYSTEM, audio::PROCESSES, audio::GLOBAL)
        .into_iter()
        .filter_map(|object| Some((object, u32::try_from(audio::get::<i32>(object, audio::PROCESS_PID)?).ok()?)))
        .collect()
}

/// The audio processes of the chosen application, or LocalFlow's own ones to leave out of a system recording.
pub fn tapped_processes(application: Option<u32>) -> Vec<audio::ObjectId> {
    autoreleasepool(|_| {
        let mut objects: Vec<_> = processes()
            .into_iter()
            .filter(|(_, pid)| match application {
                Some(application) => *pid == application || !own_process(*pid) && application_pid(*pid) == application,
                None => own_process(*pid),
            })
            .map(|(object, _)| object)
            .collect();
        objects.sort_unstable();
        objects
    })
}

#[derive(Default)]
struct Activity {
    capture: bool,
    render: bool,
    device: Option<String>,
}

/// Audio activity of every application; helper processes count for their application.
fn activity() -> BTreeMap<u32, Activity> {
    let mut result = BTreeMap::<u32, Activity>::new();
    for (object, pid) in processes() {
        if own_process(pid) {
            continue;
        }
        let entry = result.entry(application_pid(pid)).or_default();
        let running = |selector| audio::get::<u32>(object, selector).unwrap_or(0) != 0;
        entry.render |= running(audio::PROCESS_OUTPUT);
        if running(audio::PROCESS_INPUT) {
            entry.capture = true;
            if entry.device.is_none() {
                entry.device = audio::list::<audio::ObjectId>(object, audio::PROCESS_DEVICES, audio::INPUT)
                    .into_iter()
                    .find_map(|device| audio::text(device, audio::DEVICE_UID));
            }
        }
    }
    result
}

fn candidates(activity: &BTreeMap<u32, Activity>) -> Vec<Value> {
    let capturing: Vec<_> = activity
        .iter()
        .filter(|(_, activity)| activity.capture)
        .filter_map(|(pid, activity)| Some((*pid, activity, application(*pid)?)))
        .collect();
    let ids = calls(&capturing.iter().map(|(pid, ..)| *pid).collect::<Vec<_>>());
    capturing
        .into_iter()
        .zip(ids)
        .map(|((pid, activity, application), id)| {
            json!({"callId":id,"processId":pid,"application":application.name,"bundleId":application.bundle_id,
                "microphoneDeviceId":activity.device,"capture":true,"render":activity.render})
        })
        .collect()
}

pub fn detect(_: bool) -> Result<Value, String> {
    autoreleasepool(|_| {
        // Asking which process records is far cheaper than finding out who all of them are.
        let recording = processes()
            .into_iter()
            .any(|(object, _)| audio::get::<u32>(object, audio::PROCESS_INPUT).unwrap_or(0) != 0);
        let activity = if recording { activity() } else { BTreeMap::new() };
        Ok(json!({"candidates":candidates(&activity)}))
    })
}

pub fn probe() -> Result<Value, String> {
    autoreleasepool(|_| {
        let support = super::audio::tap_support();
        let mut devices = Vec::new();
        for (scope, source, default) in [
            (audio::INPUT, "microphone", audio::DEFAULT_INPUT),
            (audio::OUTPUT, "remote", audio::DEFAULT_OUTPUT),
        ] {
            let default = audio::get::<audio::ObjectId>(audio::SYSTEM, default);
            for device in audio::list::<audio::ObjectId>(audio::SYSTEM, audio::DEVICES, audio::GLOBAL) {
                let Some(id) = audio::text(device, audio::DEVICE_UID) else { continue };
                if id.starts_with(super::audio::DEVICE_PREFIX) || audio::list::<u32>(device, audio::STREAMS, scope).is_empty() {
                    continue;
                }
                let label = audio::text(device, audio::NAME).unwrap_or_else(|| id.clone());
                devices.push(json!({"id":id,"label":label,"source":source,"default":Some(device) == default}));
            }
        }
        let activity = activity();
        let mut sessions = Vec::new();
        for (pid, activity) in &activity {
            let Some(application) = application(*pid) else { continue };
            for (source, active) in [("microphone", activity.capture), ("remote", activity.render)] {
                if active || source == "remote" {
                    sessions.push(json!({"id":format!("{pid}:{source}"),"deviceId":if source == "microphone" { activity.device.clone() } else { None },
                        "source":source,"processId":pid,"audioProcessId":pid,"application":application.name,"bundleId":application.bundle_id,"active":active}));
                }
            }
        }
        Ok(json!({"supported":true,"platform":"macos","permissions":permissions(),"processLoopback":support.is_ok(),
            "processLoopbackError":support.as_ref().err(),"devices":devices,"sessions":sessions,
            "candidates":super::audible(candidates(&activity)),"warnings":support.err().into_iter().collect::<Vec<_>>()}))
    })
}

fn microphone_permission() -> &'static str {
    let Some(class) = AnyClass::get(c"AVCaptureDevice") else { return "unknown" };
    // "soun" is the documented value of AVMediaTypeAudio.
    let status: isize = unsafe { msg_send![class, authorizationStatusForMediaType: ns_string!("soun")] };
    match status {
        0 => "undetermined",
        3 => "granted",
        _ => "denied",
    }
}

fn tcc(name: &std::ffi::CStr) -> Option<*mut c_void> {
    audio::symbol(Some(c"/System/Library/PrivateFrameworks/TCC.framework/TCC"), name)
}

/// There is no public call for this permission, and a tap without it delivers silence instead of an error.
fn system_audio_permission() -> &'static str {
    let Some(preflight) = tcc(c"TCCAccessPreflight").filter(|_| super::audio::tap_support().is_ok()) else {
        return "unknown";
    };
    let preflight: unsafe extern "C" fn(*const NSString, *const c_void) -> i32 = unsafe { std::mem::transmute(preflight) };
    match unsafe { preflight(ns_string!("kTCCServiceAudioCapture"), std::ptr::null()) } {
        0 => "granted",
        1 => "denied",
        2 => "undetermined",
        _ => "unknown",
    }
}

fn permissions() -> Value {
    json!({"microphone":microphone_permission(),"systemAudio":system_audio_permission()})
}

/// Shows the system's question when it was not answered yet, and waits for the answer.
pub fn request_permission(kind: &str) -> Result<Value, String> {
    let (send, answer) = mpsc::channel();
    let block = block2::RcBlock::new(move |_: Bool| {
        let _ = send.send(());
    });
    let asked = match kind {
        "microphone" if microphone_permission() == "undetermined" => {
            let class = AnyClass::get(c"AVCaptureDevice").ok_or("The microphone permission is unavailable.")?;
            let _: () = unsafe { msg_send![class, requestAccessForMediaType: ns_string!("soun"), completionHandler: &*block] };
            true
        }
        "system-audio" if system_audio_permission() == "undetermined" => match tcc(c"TCCAccessRequest") {
            Some(request) => {
                let request: unsafe extern "C" fn(*const NSString, *const c_void, &block2::Block<dyn Fn(Bool)>) =
                    unsafe { std::mem::transmute(request) };
                unsafe { request(ns_string!("kTCCServiceAudioCapture"), std::ptr::null(), &block) };
                true
            }
            None => false,
        },
        _ => false,
    };
    if asked {
        let _ = answer.recv_timeout(Duration::from_secs(120));
    }
    Ok(permissions())
}

pub fn microphone_allowed() -> Result<(), String> {
    match microphone_permission() {
        "denied" => Err("LocalFlow may not use the microphone. Allow it in System Settings > Privacy & Security > Microphone.".into()),
        "undetermined" => Err("macOS is waiting for your answer about the microphone.".into()),
        _ => Ok(()),
    }
}

pub fn system_audio_allowed() -> Result<(), String> {
    static ASKED: AtomicBool = AtomicBool::new(false);
    match system_audio_permission() {
        "denied" => Err("LocalFlow may not record the audio of other applications. Allow it in System Settings > Privacy & Security > Screen & System Audio Recording.".into()),
        "undetermined" => {
            // The microphone records meanwhile; the call audio joins once the user agrees.
            if !ASKED.swap(true, Ordering::Relaxed) {
                std::thread::spawn(|| request_permission("system-audio"));
            }
            Err("macOS is waiting for your permission to record the audio of other applications.".into())
        }
        _ => Ok(()),
    }
}

pub fn settings_url(kind: &str) -> &'static str {
    if kind == "microphone" {
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone"
    } else {
        "x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn helpers_belong_to_the_outermost_application() {
        let helper = "/Applications/Google Chrome.app/Contents/Frameworks/X.framework/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper";
        assert_eq!(bundle(helper), Some("/Applications/Google Chrome.app"));
        assert_eq!(bundle("/usr/bin/afplay"), None);
    }

    #[test]
    fn probe_reads_devices_without_recording() {
        let result = probe().unwrap();
        assert_eq!(result["platform"], "macos");
        assert!(result["devices"].is_array() && result["sessions"].is_array());
        assert!(result["candidates"].as_array().unwrap().iter().all(|call| call["confirmedCall"] == false));
        assert!(own_process(std::process::id()));
    }
}
