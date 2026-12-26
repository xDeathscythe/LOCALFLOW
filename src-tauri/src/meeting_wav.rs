use serde_json::{json, Value};
use std::{
    fs::{File, OpenOptions},
    io::{Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

// Speech recognition gets whole sentences: a chunk ends at the first pause in speech after MIN_SECONDS.
const MIN_SECONDS: u64 = 12;
const MAX_SECONDS: u64 = 28;
const WINDOWS_PER_SECOND: u32 = 50;
const PAUSE_WINDOWS: u32 = 15; // 300 ms

/// Loudness from 0 to 1 as people perceive it: 0 is silence (-50 dB and below), 1 is full scale.
pub fn level(peak: f32) -> f32 {
    ((20.0 * peak.max(1e-6).log10() + 50.0) / 50.0).clamp(0.0, 1.0)
}

// PCM is streamed straight to disk; a crash loses at most the unfinished packet.
pub struct ChunkWriter {
    directory: PathBuf,
    session_id: String,
    source: &'static str,
    rate: u32,
    channels: u16,
    index: u64,
    current: Option<Chunk>,
    /// Peak of the last packet, and of everything since the level was last shown.
    pub peak: f32,
    pub level_peak: f32,
    last_signal: Instant,
    pub storage_failed: bool,
}

struct Chunk {
    file: File,
    temporary: PathBuf,
    sidecar: PathBuf,
    start_ms: f64,
    frames: u64,
    synced: Instant,
    pause: Pause,
}

/// Finds a quiet stretch relative to the speech before it, so steady background noise counts as quiet.
#[derive(Default)]
struct Pause {
    energy: f64,
    samples: u32,
    loudest: f64,
    quiet: u32,
}
impl Pause {
    fn add(&mut self, bytes: &[u8]) {
        for sample in bytes.chunks_exact(2) {
            let sample = f64::from(i16::from_le_bytes([sample[0], sample[1]])) / 32768.0;
            self.energy += sample * sample;
            self.samples += 1;
        }
    }
    /// Ends a window and tells whether the quiet stretch is long enough.
    fn window(&mut self) -> bool {
        let loudness = (self.energy / f64::from(self.samples.max(1))).sqrt();
        // The reference fades within seconds: one bang must not make later speech look quiet.
        self.loudest = (self.loudest * 0.995).max(loudness);
        self.quiet = if loudness < (self.loudest * 0.08).max(0.002) { self.quiet + 1 } else { 0 };
        (self.energy, self.samples) = (0.0, 0);
        self.quiet >= PAUSE_WINDOWS
    }
}

fn header(rate: u32, channels: u16, frames: u64) -> [u8; 44] {
    let bytes = (frames * u64::from(channels) * 2) as u32;
    let mut result = [0u8; 44];
    result[0..4].copy_from_slice(b"RIFF");
    result[4..8].copy_from_slice(&(bytes + 36).to_le_bytes());
    result[8..16].copy_from_slice(b"WAVEfmt ");
    result[16..20].copy_from_slice(&16u32.to_le_bytes());
    result[20..22].copy_from_slice(&1u16.to_le_bytes());
    result[22..24].copy_from_slice(&channels.to_le_bytes());
    result[24..28].copy_from_slice(&rate.to_le_bytes());
    result[28..32].copy_from_slice(&(rate * u32::from(channels) * 2).to_le_bytes());
    result[32..34].copy_from_slice(&(channels * 2).to_le_bytes());
    result[34..36].copy_from_slice(&16u16.to_le_bytes());
    result[36..40].copy_from_slice(b"data");
    result[40..44].copy_from_slice(&bytes.to_le_bytes());
    result
}

impl ChunkWriter {
    pub fn new(
        directory: &Path,
        session_id: &str,
        source: &'static str,
        rate: u32,
        channels: u16,
    ) -> Self {
        Self {
            directory: directory.into(),
            session_id: session_id.into(),
            source,
            rate,
            channels,
            index: 0,
            current: None,
            peak: 0.0,
            level_peak: 0.0,
            last_signal: Instant::now(),
            storage_failed: false,
        }
    }

    fn begin(&mut self, start_ms: f64) -> Result<(), String> {
        let stem = format!(
            "{}-{:06}-{:012}",
            self.source,
            self.index,
            (start_ms * 1000.0).round() as u64
        );
        let temporary = self.directory.join(format!("{stem}.wav.part"));
        let sidecar = self.directory.join(format!("{stem}.wav.part.json"));
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|e| e.to_string())?;
        file.write_all(&header(self.rate, self.channels, 0))
            .map_err(|e| e.to_string())?;
        file.sync_data().map_err(|e| e.to_string())?;
        let mut metadata = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&sidecar)
            .map_err(|e| e.to_string())?;
        serde_json::to_writer(&mut metadata, &json!({"sessionId":self.session_id,"source":self.source,"index":self.index,"startMs":start_ms,"sampleRate":self.rate,"channels":self.channels})).map_err(|e| e.to_string())?;
        metadata.sync_all().map_err(|e| e.to_string())?;
        self.current = Some(Chunk {
            file,
            temporary,
            sidecar,
            start_ms,
            frames: 0,
            synced: Instant::now(),
            pause: Pause::default(),
        });
        Ok(())
    }

    pub fn expected_ms(&self) -> Option<f64> {
        self.current
            .as_ref()
            .map(|chunk| chunk.start_ms + chunk.frames as f64 * 1000.0 / f64::from(self.rate))
    }

    /// Playback sends no packets while it is silent. What was said before is not kept waiting for the next word.
    pub fn idle_since(&self, now_ms: f64) -> bool {
        self.expected_ms().is_some_and(|end| now_ms > end + 750.0)
    }
    /// Nothing was heard for so long that it may be the wrong source.
    pub fn quiet(&self) -> bool {
        self.last_signal.elapsed() >= Duration::from_secs(15)
    }

    pub fn index(&self) -> u64 {
        self.index
    }
    pub fn set_index(&mut self, index: u64) {
        self.index = index;
    }

    /// Adds one packet from the system. A jump in its clock ends the chunk and is reported as a gap.
    pub fn packet(
        &mut self,
        bytes: &[u8],
        start_ms: f64,
        discontinuity: bool,
        estimated: bool,
    ) -> Result<Vec<Value>, String> {
        let mut events = Vec::new();
        // The first packet can carry the mark of a jump, although no audio came before it.
        let gap = self.expected_ms().map(|expected| start_ms - expected);
        if let Some(gap_ms) = gap.filter(|ms| discontinuity || ms.abs() > 80.0) {
            events.extend(self.finish()?);
            events.push(json!({"type":"gap","source":self.source,"startMs":start_ms,"durationMs":gap_ms.max(0.0),"reason":"audio-discontinuity","timestampEstimated":estimated}));
        }
        self.peak = bytes
            .chunks_exact(2)
            .map(|v| i16::from_le_bytes([v[0], v[1]]).unsigned_abs())
            .max()
            .unwrap_or(0) as f32
            / 32768.0;
        self.level_peak = self.level_peak.max(self.peak);
        // The Windows converter can dither digital silence by one bit.
        if self.peak > 1.0 / 32768.0 {
            self.last_signal = Instant::now();
        }
        let chunks = self.write(bytes, start_ms);
        self.storage_failed |= chunks.is_err();
        events.extend(chunks?);
        Ok(events)
    }

    fn write(&mut self, mut bytes: &[u8], mut start_ms: f64) -> Result<Vec<Value>, String> {
        let align = usize::from(self.channels) * 2;
        if bytes.len() % align != 0 {
            return Err("Audio packet is not frame aligned.".into());
        }
        let window = u64::from(self.rate / WINDOWS_PER_SECOND);
        let mut completed = Vec::new();
        while !bytes.is_empty() {
            if self.current.is_none() {
                self.begin(start_ms)?;
            }
            let chunk = self.current.as_mut().unwrap();
            let frames = (bytes.len() / align).min((window - chunk.frames % window) as usize);
            let length = frames * align;
            chunk
                .file
                .write_all(&bytes[..length])
                .map_err(|e| format!("Cannot save {} audio: {e}", self.source))?;
            chunk.frames += frames as u64;
            chunk.pause.add(&bytes[..length]);
            let paused = chunk.frames % window == 0 && chunk.pause.window();
            let seconds = chunk.frames / u64::from(self.rate);
            if chunk.synced.elapsed().as_secs() >= 1 {
                chunk
                    .file
                    .seek(SeekFrom::Start(0))
                    .map_err(|e| e.to_string())?;
                chunk
                    .file
                    .write_all(&header(self.rate, self.channels, chunk.frames))
                    .map_err(|e| e.to_string())?;
                chunk
                    .file
                    .seek(SeekFrom::End(0))
                    .map_err(|e| e.to_string())?;
                chunk.file.sync_data().map_err(|e| e.to_string())?;
                chunk.synced = Instant::now();
            }
            bytes = &bytes[length..];
            start_ms += frames as f64 * 1000.0 / f64::from(self.rate);
            if paused && seconds >= MIN_SECONDS || seconds >= MAX_SECONDS {
                if let Some(value) = self.finish()? {
                    completed.push(value);
                }
            }
        }
        Ok(completed)
    }

    pub fn finish(&mut self) -> Result<Option<Value>, String> {
        let result = self.close();
        self.storage_failed |= result.is_err();
        result
    }

    fn close(&mut self) -> Result<Option<Value>, String> {
        let Some(mut chunk) = self.current.take() else {
            return Ok(None);
        };
        chunk
            .file
            .seek(SeekFrom::Start(0))
            .map_err(|e| e.to_string())?;
        chunk
            .file
            .write_all(&header(self.rate, self.channels, chunk.frames))
            .map_err(|e| e.to_string())?;
        chunk.file.sync_all().map_err(|e| e.to_string())?;
        drop(chunk.file);
        let end_ms = chunk.start_ms + chunk.frames as f64 * 1000.0 / f64::from(self.rate);
        let name = format!(
            "{}-{:06}-{:012}-{:012}.wav",
            self.source,
            self.index,
            (chunk.start_ms * 1000.0).round() as u64,
            (end_ms * 1000.0).round() as u64
        );
        let path = self.directory.join(name);
        if path.exists() {
            return Err("A recorded audio chunk already exists; refusing to overwrite it.".into());
        }
        std::fs::rename(&chunk.temporary, &path).map_err(|e| e.to_string())?;
        let value = json!({"type":"chunk","sessionId":self.session_id,"id":format!("{}-{}",self.source,self.index),
            "source":self.source,"index":self.index,"path":path,"startMs":chunk.start_ms,"endMs":end_ms,
            "sampleRate":self.rate,"channels":self.channels,"frames":chunk.frames});
        let mut manifest = OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.directory.join("manifest.jsonl"))
            .map_err(|e| e.to_string())?;
        writeln!(manifest, "{value}").map_err(|e| e.to_string())?;
        manifest.sync_all().map_err(|e| e.to_string())?;
        let _ = std::fs::remove_file(chunk.sidecar);
        self.index += 1;
        Ok(Some(value))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 16000;

    fn folder() -> PathBuf {
        static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let root = std::env::temp_dir().join(format!(
            "localflow-wav-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir(&root).unwrap();
        root
    }

    /// A tone of this amplitude; speech in these tests is loud, a pause is soft noise.
    fn tone(seconds: f64, amplitude: f64) -> Vec<u8> {
        (0..(seconds * f64::from(RATE)) as usize)
            .flat_map(|i| (((i as f64 * 0.3).sin() * amplitude * 32767.0) as i16).to_le_bytes())
            .collect()
    }

    /// Feeds 10 ms packets like a sound card and returns the finished chunks.
    fn record(samples: &[u8], start_ms: f64) -> (PathBuf, Vec<Value>) {
        let root = folder();
        let mut writer = ChunkWriter::new(&root, "test", "remote", RATE, 1);
        let mut chunks = Vec::new();
        for (index, packet) in samples.chunks(320).enumerate() {
            chunks.extend(writer.packet(packet, start_ms + index as f64 * 10.0, false, false).unwrap());
        }
        chunks.extend(writer.finish().unwrap());
        (root, chunks)
    }

    #[test]
    fn wav_chunks_preserve_samples_and_clock() {
        let samples = tone(60.0, 0.5);
        let (root, chunks) = record(&samples, 175.0);
        assert_eq!(chunks.len(), 3);
        assert_eq!(chunks[0]["startMs"], 175.0);
        assert_eq!(chunks[0]["endMs"], 28175.0);
        assert_eq!(chunks[2]["endMs"], 60175.0);
        let mut recovered = Vec::new();
        for chunk in chunks {
            let content = std::fs::read(chunk["path"].as_str().unwrap()).unwrap();
            assert_eq!(&content[..4], b"RIFF");
            assert_eq!(
                u32::from_le_bytes(content[40..44].try_into().unwrap()) as usize,
                content.len() - 44
            );
            recovered.extend_from_slice(&content[44..]);
        }
        assert!(recovered == samples);
        assert_eq!(
            std::fs::read_to_string(root.join("manifest.jsonl")).unwrap().lines().count(),
            3
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn chunks_end_at_a_pause_in_speech() {
        // Pauses before 12 s and shorter than 300 ms do not end the chunk; background noise is still a pause.
        let samples = [
            tone(5.0, 0.4), tone(1.0, 0.01), tone(8.0, 0.4), tone(0.2, 0.01),
            tone(3.0, 0.4), tone(0.8, 0.01), tone(4.0, 0.4),
        ]
        .concat();
        let (root, chunks) = record(&samples, 0.0);
        assert_eq!(chunks.len(), 2);
        let end = chunks[0]["endMs"].as_f64().unwrap();
        assert!((17_490.0..=17_540.0).contains(&end), "the chunk ended at {end}");
        assert_eq!(chunks[1]["startMs"], end);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_bang_does_not_make_speech_look_quiet() {
        let samples = [tone(2.0, 0.05), tone(0.1, 1.0), tone(20.0, 0.05)].concat();
        let (root, chunks) = record(&samples, 0.0);
        assert_eq!(chunks.len(), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_clock_jump_starts_a_new_chunk() {
        let root = folder();
        let mut writer = ChunkWriter::new(&root, "test", "microphone", RATE, 1);
        assert!(writer.packet(&tone(0.1, 0.5), 0.0, false, false).unwrap().is_empty());
        assert!(writer.packet(&tone(0.1, 0.5), 150.0, false, false).unwrap().is_empty());
        let events = writer.packet(&tone(0.1, 0.5), 1200.0, false, false).unwrap();
        assert_eq!(events[0]["type"], "chunk");
        assert_eq!((&events[1]["type"], &events[1]["durationMs"]), (&json!("gap"), &json!(1000.0)));
        assert_eq!(writer.expected_ms(), Some(1300.0));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn playback_that_falls_silent_is_saved_without_a_gap() {
        let root = folder();
        let mut writer = ChunkWriter::new(&root, "test", "remote", RATE, 1);
        // The first packet carries the mark of a jump, although nothing came before it.
        assert!(writer.packet(&tone(0.5, 0.5), 40.0, true, false).unwrap().is_empty());
        assert!(!writer.idle_since(1200.0) && writer.idle_since(1300.0) && !writer.quiet());
        assert_eq!(writer.finish().unwrap().unwrap()["endMs"], 540.0);
        assert!(!writer.idle_since(9000.0));
        assert!(writer.packet(&tone(0.5, 0.5), 9000.0, true, false).unwrap().is_empty());
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn level_follows_perceived_loudness() {
        assert_eq!((level(0.0), level(1.0)), (0.0, 1.0));
        assert!((level(0.1) - 0.6).abs() < 0.001);
        assert!(level(0.05) > 0.4 && level(0.002) == 0.0);
    }
}
