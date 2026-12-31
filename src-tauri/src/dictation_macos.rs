// WKWebView can leave getUserMedia pending while its window is hidden. The
// system recorder does not need to activate the window or change keyboard focus.
use objc2::{
    msg_send,
    rc::{Allocated, Retained},
    runtime::{AnyClass, AnyObject},
};
use objc2_foundation::{ns_string, NSDictionary, NSError, NSNumber, NSString};
use serde_json::{json, Value};
use std::{cell::RefCell, path::PathBuf, sync::atomic::Ordering};
use tauri::Manager;

struct Recording {
    id: u64,
    file: PathBuf,
    recorder: Retained<AnyObject>,
}

thread_local! {
    static CURRENT: RefCell<Option<Recording>> = const { RefCell::new(None) };
}

fn start(app: &tauri::AppHandle) -> Result<Recording, String> {
    let id = app
        .state::<crate::Desktop>()
        .sequence
        .fetch_add(1, Ordering::Relaxed);
    let root = crate::paths::profile()?.join("runtime/temp");
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let file = root.join(format!("recording-{}-{id}.m4a", std::process::id()));
    let path = NSString::from_str(&file.to_string_lossy());
    let settings = NSDictionary::<NSString, NSNumber>::from_slices(
        &[
            ns_string!("AVFormatIDKey"),
            ns_string!("AVSampleRateKey"),
            ns_string!("AVNumberOfChannelsKey"),
            ns_string!("AVEncoderBitRateKey"),
        ],
        &[
            &NSNumber::new_u32(u32::from_be_bytes(*b"aac ")),
            &NSNumber::new_f64(44100.0),
            &NSNumber::new_i32(1),
            &NSNumber::new_i32(96000),
        ],
    );
    let class = AnyClass::get(c"AVAudioRecorder").ok_or("Audio recorder unavailable.")?;
    let url_class = AnyClass::get(c"NSURL").ok_or("File URLs unavailable.")?;
    // The recorder is created, used and dropped on the main thread.
    unsafe {
        let url: Retained<AnyObject> = msg_send![url_class, fileURLWithPath: &*path];
        let empty: Allocated<AnyObject> = msg_send![class, alloc];
        let mut error: Option<Retained<NSError>> = None;
        let recorder: Option<Retained<AnyObject>> =
            msg_send![empty, initWithURL: &*url, settings: &*settings, error: &mut error];
        let recorder = recorder.ok_or_else(|| {
            error
                .map(|e| e.localizedDescription().to_string())
                .unwrap_or_else(|| "Could not prepare the microphone.".into())
        })?;
        let started: bool = msg_send![&recorder, record];
        if !started {
            let _ = std::fs::remove_file(&file);
            return Err("Could not start the microphone.".into());
        }
        Ok(Recording { id, file, recorder })
    }
}

fn change(app: &tauri::AppHandle, finish: Option<(u64, bool)>) -> Result<Value, String> {
    CURRENT.with_borrow_mut(|slot| {
        let Some((id, discard)) = finish else {
            if slot.is_some() {
                return Err("Dictation is already recording.".into());
            }
            let session = start(app)?;
            let id = session.id;
            *slot = Some(session);
            return Ok(json!(id));
        };
        if slot.as_ref().map(|session| session.id) != Some(id) {
            return Err("This dictation has already ended.".into());
        }
        let session = slot.take().unwrap();
        let _: () = unsafe { msg_send![&session.recorder, stop] };
        if discard {
            let _ = std::fs::remove_file(session.file);
            return Ok(Value::Null);
        }
        let file = session.file.to_string_lossy().into_owned();
        *app.state::<crate::Desktop>().last_recording.lock().unwrap() = Some(file.clone());
        Ok(json!(file))
    })
}

pub async fn dispatch(app: &tauri::AppHandle, args: Value) -> Result<Value, String> {
    let finish = if args[0].is_null() {
        tauri::async_runtime::spawn_blocking(crate::meeting::allow_dictation)
            .await
            .map_err(|e| e.to_string())??;
        None
    } else {
        Some((
            args[0].as_u64().ok_or("Invalid recording.")?,
            args[1] == true,
        ))
    };
    let handle = app.clone();
    let (send, answer) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = send.send(change(&handle, finish));
    })
    .map_err(|e| e.to_string())?;
    answer.await.map_err(|e| e.to_string())?
}
