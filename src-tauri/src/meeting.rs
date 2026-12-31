use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[cfg_attr(windows, path = "meeting_audio.rs")]
#[cfg_attr(target_os = "macos", path = "meeting_audio_macos.rs")]
mod audio;
#[cfg(target_os = "macos")]
#[path = "meeting_coreaudio.rs"]
mod coreaudio;
#[cfg(windows)]
#[path = "meeting_apps.rs"]
mod apps;
#[cfg_attr(windows, path = "meeting_probe.rs")]
#[cfg_attr(target_os = "macos", path = "meeting_probe_macos.rs")]
mod probe;
#[path = "meeting_wav.rs"]
mod wav;

#[cfg(target_os = "macos")]
pub fn allow_dictation() -> Result<(), String> {
    probe::request_permission("microphone")?;
    probe::microphone_allowed()
}

/// Gives every call of an application its own id, although the systems only tell who uses the microphone now.
#[derive(Default)]
struct Calls(HashMap<u32, Call>);
struct Call {
    id: String,
    missing: Option<Instant>,
}
impl Calls {
    /// An application that changes its device lets go of the microphone for a moment; that is still the same call.
    const PAUSE: Duration = Duration::from_secs(6);

    fn update(&mut self, now: Instant, pids: &[u32]) -> Vec<String> {
        for (pid, call) in &mut self.0 {
            if !pids.contains(pid) {
                call.missing.get_or_insert(now);
            }
        }
        self.0.retain(|_, call| call.missing.is_none_or(|since| now - since < Self::PAUSE));
        pids.iter()
            .map(|pid| {
                let started = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
                let new = || Call { id: format!("{pid}:{started}"), missing: None };
                let call = self.0.entry(*pid).or_insert_with(new);
                call.missing = None;
                call.id.clone()
            })
            .collect()
    }
}
fn calls(pids: &[u32]) -> Vec<String> {
    static CALLS: OnceLock<Mutex<Calls>> = OnceLock::new();
    CALLS.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner()).update(Instant::now(), pids)
}

/// Applications that record and play at once; that alone does not prove a call.
fn audible(mut candidates: Vec<Value>) -> Vec<Value> {
    candidates.retain(|candidate| candidate["render"] == true);
    for candidate in &mut candidates {
        candidate["confirmedCall"] = json!(false);
        candidate["confidence"] = json!("audio-activity");
    }
    candidates
}

mod controller {
    use super::*;
    use std::{
        path::PathBuf,
        sync::{mpsc, Arc},
        thread::{self, JoinHandle},
    };
    use tauri::{Emitter, Manager};
    use tauri_plugin_opener::OpenerExt;

    const SOURCES: [&str; 2] = ["microphone", "remote"];

    type Reply = mpsc::Sender<Result<Value, String>>;
    struct Command(Value, Reply);
    #[derive(Default)]
    struct Controller {
        sender: Option<mpsc::Sender<Command>>,
        thread: Option<JoinHandle<()>>,
        status: Arc<Mutex<Value>>,
    }
    static RECORDER: OnceLock<Mutex<Controller>> = OnceLock::new();
    fn recorder() -> &'static Mutex<Controller> {
        RECORDER.get_or_init(|| Mutex::new(Controller::default()))
    }

    fn notify(app: &tauri::AppHandle, event: Value) {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let bridge = app.state::<crate::Desktop>().bridge.clone();
            if let Err(error) = bridge
                .call(&app, "meeting-native-event", json!([event]))
                .await
            {
                eprintln!("Meeting host event: {error}");
            }
        });
    }

    fn directory(value: &Value) -> Result<PathBuf, String> {
        let id = value["sessionId"]
            .as_str()
            .filter(|id| {
                !id.is_empty()
                    && id.len() <= 128
                    && id
                        .bytes()
                        .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
            })
            .ok_or("Invalid meeting session ID.")?;
        let expected = crate::paths::profile()?
            .join("meetings")
            .join(id)
            .join("audio");
        std::fs::create_dir_all(&expected).map_err(|e| e.to_string())?;
        let canonical = dunce::canonicalize(&expected).map_err(|e| e.to_string())?;
        let base = dunce::canonicalize(crate::paths::profile()?).map_err(|e| e.to_string())?;
        if !canonical.starts_with(base.join("meetings")) {
            return Err("Meeting audio path leaves the LocalFlow profile.".into());
        }
        if let Some(requested) = value["directory"].as_str() {
            let requested = dunce::canonicalize(requested)
                .map_err(|e| format!("Meeting directory is unavailable: {e}"))?;
            if requested != canonical {
                return Err("Meeting audio directory does not match its session.".into());
            }
        }
        if std::fs::read_dir(&canonical)
            .map_err(|e| e.to_string())?
            .next()
            .is_some()
        {
            return Err(
                "This meeting already has audio. Recover it before starting a new session.".into(),
            );
        }
        Ok(canonical)
    }

    pub fn dispatch(app: tauri::AppHandle, mut value: Value) -> Result<Value, String> {
        let action = value["action"]
            .as_str()
            .ok_or("Missing meeting action.")?
            .to_owned();
        match action.as_str() {
            "probe" | "sources" => return probe::probe(),
            "detect" => return probe::detect(value["browser"] == true),
            "request-permission" | "open-privacy-settings" => {
                let kind = value["kind"]
                    .as_str()
                    .filter(|kind| matches!(*kind, "microphone" | "system-audio"))
                    .ok_or("Unknown recording permission.")?;
                if action == "request-permission" {
                    return probe::request_permission(kind);
                }
                app.opener()
                    .open_url(probe::settings_url(kind), None::<&str>)
                    .map_err(|e| e.to_string())?;
                return Ok(Value::Null);
            }
            // The system's question about the microphone comes before the recording, not during it.
            "start" => drop(probe::request_permission("microphone")),
            _ => {}
        }
        let mut manager = recorder().lock().map_err(|e| e.to_string())?;
        if action == "status" {
            let state = manager.status.lock().map_err(|e| e.to_string())?.clone();
            return Ok(if state.is_null() {
                json!({"state":"idle"})
            } else {
                state
            });
        }
        if action == "start" {
            if manager
                .thread
                .as_ref()
                .is_some_and(|thread| !thread.is_finished())
            {
                let state = manager.status.lock().map_err(|e| e.to_string())?.clone();
                if state["sessionId"] == value["sessionId"] {
                    return Ok(state);
                }
                return Err("Another meeting is already being recorded.".into());
            }
            if let Some(thread) = manager.thread.take() {
                let _ = thread.join();
            }
            let mode = value["loopbackMode"]
                .as_str()
                .unwrap_or("process")
                .to_owned();
            if !matches!(mode.as_str(), "process" | "system") {
                return Err("Unknown meeting audio source mode.".into());
            }
            if mode == "process" {
                let pid = value["processId"]
                    .as_u64()
                    .filter(|pid| *pid > 0 && *pid <= u32::MAX as u64)
                    .ok_or("Choose the application whose audio should be recorded.")?
                    as u32;
                if pid == std::process::id() || probe::process_path(pid).is_none() {
                    return Err("The selected application is no longer available.".into());
                }
            }
            value["loopbackMode"] = json!(mode);
            let path = directory(&value)?;
            value["directory"] = json!(path);
            let state = manager.status.clone();
            *state.lock().map_err(|e| e.to_string())? =
                json!({"state":"starting","sessionId":value["sessionId"]});
            let (sender, receiver) = mpsc::channel();
            let (ready, result) = mpsc::channel();
            manager.sender = Some(sender.clone());
            manager.thread = Some(thread::spawn(move || {
                run(app, value, path, receiver, ready, state)
            }));
            return match result.recv_timeout(Duration::from_secs(20)) {
                Ok(result) => result,
                Err(_) => {
                    let (reply, _) = mpsc::channel();
                    let _ = sender.send(Command(json!({"action":"stop"}), reply));
                    Err("Meeting audio initialization timed out; recording was cancelled.".into())
                }
            };
        }
        if !matches!(action.as_str(), "pause" | "resume" | "stop" | "mute" | "set-source") {
            return Err("Unknown meeting action.".into());
        }
        let current = manager.status.lock().map_err(|e| e.to_string())?.clone();
        if let Some(id) = value["sessionId"].as_str() {
            if current["sessionId"] != id {
                return Err("The active recording belongs to another meeting.".into());
            }
        }
        if manager
            .thread
            .as_ref()
            .is_none_or(|thread| thread.is_finished())
        {
            return if action == "stop" {
                Ok(current)
            } else {
                Err("No meeting recording is active.".into())
            };
        }
        let (reply, result) = mpsc::channel();
        manager
            .sender
            .as_ref()
            .ok_or("Meeting recorder is unavailable.")?
            .send(Command(value, reply))
            .map_err(|e| e.to_string())?;
        // The native thread flushes WAVs and the manifest before acknowledging stop/pause.
        result
            .recv_timeout(Duration::from_secs(20))
            .map_err(|_| "Meeting recorder did not acknowledge the command.".to_owned())?
    }

    fn publish(
        app: &tauri::AppHandle,
        session_id: &str,
        mut events: Vec<Value>,
        chunks: &mut Vec<Value>,
    ) {
        for mut event in events.drain(..) {
            event["sessionId"] = json!(session_id);
            if event["type"] == "chunk" {
                chunks.push(event.clone());
            }
            notify(app, event);
        }
    }

    struct Runtime {
        config: Value,
        directory: PathBuf,
        streams: [Option<audio::Stream>; 2],
        indices: [u64; 2],
        errors: [Option<String>; 2],
        chunks: Vec<Value>,
        paused: bool,
        muted: bool,
        origin: u64,
        fatal: bool,
    }
    impl Runtime {
        fn elapsed_ms(&self) -> u64 {
            audio::now().unwrap_or(self.origin).saturating_sub(self.origin) / 10_000
        }
        fn snapshot(&self, state: &str) -> Value {
            json!({"sessionId":self.config["sessionId"],"state":state,"elapsedMs":self.elapsed_ms(),
                "muted":self.muted,"microphoneDeviceId":self.streams[0].as_ref().and_then(|s|s.device_id.clone()),
                "processId":self.config["processId"],"loopbackMode":self.config["loopbackMode"],"directory":self.directory,
                "errors":self.errors.iter().flatten().collect::<Vec<_>>(),
                "sources":([0,1].map(|index| json!({"source":SOURCES[index],"available":self.streams[index].is_some(),
                    "peak":self.streams[index].as_ref().map(|s|s.writer.peak).unwrap_or(0.0),"error":self.errors[index],
                    "quiet":!self.paused && self.streams[index].as_ref().is_some_and(|s| s.writer.quiet()),
                    "echoCancellation":self.streams[index].as_ref().map(|s|s.echo_cancellation)})))})
        }
        fn events(&mut self, app: &tauri::AppHandle, events: Vec<Value>) {
            publish(
                app,
                self.config["sessionId"].as_str().unwrap(),
                events,
                &mut self.chunks,
            );
        }
        fn finish_source(
            &mut self,
            app: &tauri::AppHandle,
            index: usize,
            drain: bool,
        ) -> Result<(), String> {
            let Some(stream) = &mut self.streams[index] else {
                return Ok(());
            };
            let stop = stream.stop();
            let packets = if drain {
                stream.drain(self.origin, index == 0 && self.muted)
            } else {
                Ok(Vec::new())
            };
            let chunk = stream.writer.finish();
            self.indices[index] = stream.writer.index();
            if let Ok(packets) = packets.as_ref() {
                self.events(app, packets.clone());
            }
            if let Ok(Some(chunk)) = chunk.as_ref() {
                self.events(app, vec![chunk.clone()]);
            }
            chunk?;
            packets?;
            stop
        }
        fn source_error(&mut self, app: &tauri::AppHandle, index: usize, error: String) {
            let _ = self.finish_source(app, index, false);
            self.fatal |= self.streams[index]
                .as_ref()
                .is_some_and(|stream| stream.writer.storage_failed);
            self.streams[index] = None;
            if self.errors[index].as_ref() != Some(&error) {
                self.errors[index] = Some(error);
                self.report_error(app, index);
            }
        }
        fn report_error(&mut self, app: &tauri::AppHandle, index: usize) {
            let error = &self.errors[index];
            let event = json!({"type":"source-error","source":SOURCES[index],"message":error,"error":error,"fatal":self.fatal,"startMs":self.elapsed_ms()});
            self.events(app, vec![event]);
        }
        fn reconnect(&mut self, app: &tauri::AppHandle, index: usize) {
            let source = SOURCES[index];
            match audio::Stream::open(&self.config, &self.directory, source) {
                Ok(mut stream) => {
                    stream.writer.set_index(self.indices[index]);
                    if let Err(error) = if self.paused { Ok(()) } else { stream.start() } {
                        self.source_error(app, index, error);
                        return;
                    }
                    self.streams[index] = Some(stream);
                    self.errors[index] = None;
                    self.events(app, vec![json!({"type":"source-restored","source":source,"startMs":self.elapsed_ms()})]);
                }
                Err(error) => self.source_error(app, index, error),
            }
        }
        /// The loudness both windows draw; zeros end the movement when nothing is recorded.
        fn show_level(&mut self, app: &tauri::AppHandle, recording: bool) {
            let [microphone, remote] = self.streams.each_mut().map(|stream| {
                let peak = stream.as_mut().map_or(0.0, |s| std::mem::take(&mut s.writer.level_peak));
                if recording { wav::level(peak) } else { 0.0 }
            });
            for window in ["edge", "main"] {
                let _ = app.emit_to(window, "meeting-level", json!({"microphone":microphone,"remote":remote}));
            }
        }
        /// Records another application. The microphone goes on, and the old source stays until the new one is open.
        fn set_source(&mut self, app: &tauri::AppHandle, value: &Value) -> Result<(), String> {
            let pid = match value["loopbackMode"].as_str() {
                Some("system") => 0,
                Some("process") => value["processId"]
                    .as_u64()
                    .and_then(|pid| u32::try_from(pid).ok())
                    .filter(|pid| *pid > 0 && *pid != std::process::id() && probe::process_path(*pid).is_some())
                    .ok_or("The selected application is no longer available.")?,
                _ => return Err("Choose an audio source.".into()),
            };
            let mut config = self.config.clone();
            config["processId"] = json!(pid);
            config["loopbackMode"] = value["loopbackMode"].clone();
            let mut next = audio::Stream::open(&config, &self.directory, SOURCES[1])?;
            if !self.paused {
                next.start()?;
            }
            if let Err(error) = self.finish_source(app, 1, !self.paused) {
                self.source_error(app, 1, error.clone());
                return Err(error);
            }
            next.writer.set_index(self.indices[1]);
            self.streams[1] = Some(next);
            self.errors[1] = None;
            self.config = config;
            Ok(())
        }
        fn command(&mut self, app: &tauri::AppHandle, value: &Value) -> Result<Value, String> {
            match value["action"].as_str().unwrap_or_default() {
                "set-source" => self.set_source(app, value)?,
                "mute" => {
                    self.muted = value["muted"]
                        .as_bool()
                        .ok_or("Invalid microphone mute state.")?;
                }
                "pause" if !self.paused => {
                    for index in 0..2 {
                        if let Err(error) = self.finish_source(app, index, true) {
                            self.source_error(app, index, error);
                        }
                        if let Some(stream) = &self.streams[index] {
                            stream.reset()?;
                        }
                    }
                    self.paused = true;
                    self.show_level(app, false);
                }
                "resume" if self.paused => {
                    for index in 0..2 {
                        if let Some(stream) = &mut self.streams[index] {
                            if let Err(error) = stream.start() {
                                self.source_error(app, index, error);
                            }
                        }
                    }
                    self.paused = false;
                }
                "stop" => {
                    for index in 0..2 {
                        if let Err(error) = self.finish_source(app, index, true) {
                            self.source_error(app, index, error);
                        }
                    }
                    self.show_level(app, false);
                    let mut state = self.snapshot("stopped");
                    state["chunks"] = json!(self.chunks);
                    return Ok(state);
                }
                _ => {}
            }
            Ok(self.snapshot(if self.paused { "paused" } else { "recording" }))
        }
    }

    fn run(
        app: tauri::AppHandle,
        config: Value,
        directory: PathBuf,
        commands: mpsc::Receiver<Command>,
        ready: Reply,
        status: Arc<Mutex<Value>>,
    ) {
        let initialized = (|| -> Result<_, String> {
            let system = probe::init()?;
            // Open both streams before starting either, so they begin together.
            let mut opened = SOURCES.map(|source| audio::Stream::open(&config, &directory, source));
            let origin = audio::now()?;
            for stream in &mut opened {
                if let Err(error) = stream.as_mut().map_or(Ok(()), |stream| stream.start()) {
                    *stream = Err(error);
                }
            }
            // One source is enough: the other one is reported and joins as soon as it opens.
            if let [Err(microphone), Err(remote)] = &opened {
                return Err(format!("{microphone} {remote}"));
            }
            let errors = [0, 1].map(|index| opened[index].as_ref().err().cloned());
            Ok((
                system,
                Runtime {
                    config: config.clone(),
                    directory,
                    streams: opened.map(Result::ok),
                    indices: [0, 0],
                    errors,
                    chunks: Vec::new(),
                    paused: false,
                    muted: false,
                    origin,
                    fatal: false,
                },
            ))
        })();
        let (_system, mut runtime) = match initialized {
            Ok(value) => value,
            Err(error) => {
                let state =
                    json!({"sessionId":config["sessionId"],"state":"error","errors":[error]});
                *status.lock().unwrap() = state.clone();
                let _ = ready.send(Err(error));
                notify(
                    &app,
                    json!({"type":"state","sessionId":config["sessionId"],"state":"error","status":state}),
                );
                return;
            }
        };
        let state = runtime.snapshot("recording");
        *status.lock().unwrap() = state.clone();
        let _ = ready.send(Ok(state.clone()));
        notify(
            &app,
            json!({"type":"state","sessionId":config["sessionId"],"state":"recording","status":state}),
        );
        for index in 0..2 {
            if runtime.errors[index].is_some() {
                runtime.report_error(&app, index);
            }
        }
        let watch = |config: &Value| {
            config["processId"]
                .as_u64()
                .filter(|_| config["loopbackMode"] == "process")
                .and_then(|pid| probe::Process::open(pid as u32))
        };
        let mut process = watch(&config);
        let mut process_ended = false;
        let mut reported = Instant::now();
        let mut levels_shown = Instant::now();
        let mut devices_checked = Instant::now();
        loop {
            while let Ok(Command(value, reply)) = commands.try_recv() {
                let stop = value["action"] == "stop";
                let result = runtime.command(&app, &value);
                if let Ok(state) = &result {
                    if value["action"] == "set-source" {
                        process = watch(&runtime.config);
                        process_ended = false;
                    }
                    *status.lock().unwrap() = state.clone();
                    notify(
                        &app,
                        json!({"type":"state","sessionId":config["sessionId"],"state":state["state"],"status":state}),
                    );
                }
                let _ = reply.send(result);
                if stop {
                    return;
                }
            }
            if !runtime.paused {
                for index in 0..2 {
                    if let Some(stream) = &mut runtime.streams[index] {
                        match stream.drain(runtime.origin, index == 0 && runtime.muted) {
                            Ok(events) => runtime.events(&app, events),
                            Err(error) => runtime.source_error(&app, index, error),
                        }
                    }
                }
            }
            if runtime.fatal {
                let mut state = runtime
                    .command(&app, &json!({"action":"stop"}))
                    .unwrap_or_else(|_| runtime.snapshot("error"));
                state["state"] = json!("error");
                *status.lock().unwrap() = state.clone();
                notify(
                    &app,
                    json!({"type":"state","sessionId":config["sessionId"],"state":"error","status":state}),
                );
                return;
            }
            if !runtime.paused && levels_shown.elapsed() >= Duration::from_millis(60) {
                runtime.show_level(&app, true);
                levels_shown = Instant::now();
            }
            if audio::changed() || devices_checked.elapsed() >= Duration::from_secs(2) {
                for index in 0..2 {
                    let reason = runtime.streams[index].as_mut().and_then(|stream| stream.outdated(&runtime.config));
                    if let Some(reason) = reason {
                        if let Err(error) = runtime.finish_source(&app, index, !runtime.paused) {
                            runtime.source_error(&app, index, error);
                        }
                        runtime.streams[index] = None;
                        runtime.events(&app, vec![json!({"type":"gap","source":SOURCES[index],"reason":reason,"startMs":runtime.elapsed_ms()})]);
                    }
                }
                for index in 0..2 {
                    if !runtime.fatal && runtime.streams[index].is_none() {
                        runtime.reconnect(&app, index);
                    }
                }
                if !process_ended && process.as_ref().is_some_and(|process| process.ended()) {
                    process_ended = true;
                    runtime.events(&app, vec![json!({"type":"process-ended","processId":runtime.config["processId"],"startMs":runtime.elapsed_ms()})]);
                }
                devices_checked = Instant::now();
            }
            if reported.elapsed() >= Duration::from_secs(1) {
                let now = runtime.elapsed_ms() as f64;
                if let Some(remote) = runtime.streams[1].as_mut().filter(|stream| !runtime.paused && stream.writer.idle_since(now)) {
                    match remote.writer.finish() {
                        Ok(Some(chunk)) => runtime.events(&app, vec![chunk]),
                        Ok(None) => {}
                        Err(error) => runtime.source_error(&app, 1, error),
                    }
                }
                let state = runtime.snapshot(if runtime.paused {
                    "paused"
                } else {
                    "recording"
                });
                *status.lock().unwrap() = state.clone();
                notify(
                    &app,
                    json!({"type":"state","sessionId":config["sessionId"],"state":state["state"],"status":state}),
                );
                reported = Instant::now();
            }
            if runtime.paused {
                thread::sleep(Duration::from_millis(40));
            } else {
                audio::wait(&runtime.streams);
            }
        }
    }
}

pub async fn dispatch(app: &tauri::AppHandle, value: Value) -> Result<Value, String> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || controller::dispatch(app, value))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_call_keeps_its_id_until_the_microphone_is_free() {
        let (mut calls, start) = (Calls::default(), Instant::now());
        let at = |seconds| start + Duration::from_secs(seconds);
        let first = calls.update(at(0), &[7]);
        assert_eq!(calls.update(at(4), &[7, 8])[0], first[0]);
        // One missed poll is a change of device, two are the end of the call.
        assert_eq!(calls.update(at(8), &[8]).len(), 1);
        assert_eq!(calls.update(at(12), &[7, 8])[0], first[0]);
        calls.update(at(16), &[8]);
        calls.update(at(20), &[8]);
        std::thread::sleep(Duration::from_millis(2));
        assert_ne!(calls.update(at(24), &[7])[0], first[0]);
    }

    #[test]
    fn only_applications_that_also_play_audio_may_be_calls() {
        let result = audible(vec![json!({"processId":1,"render":false}), json!({"processId":2,"render":true})]);
        assert_eq!(result, [json!({"processId":2,"render":true,"confirmedCall":false,"confidence":"audio-activity"})]);
    }
}
