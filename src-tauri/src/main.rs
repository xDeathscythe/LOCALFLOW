#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod embeds;
mod assets;
mod bridge;
mod capture;
mod command_search;
#[cfg(target_os = "macos")]
mod dictation_macos;
mod edge;
mod edge_region;
mod meeting;
mod native;
mod paste;
mod notes_shell;
mod paths;
#[cfg(target_os = "macos")]
mod panel;
mod pdf;
mod quick_note;
mod location;
mod shell;
mod spelling;
mod uploads;
mod text_tools;
mod screen_text;
mod text_context;
mod test_driver;

use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;
use paths::ProfileWebview;

struct Desktop {
    bridge: Arc<bridge::Bridge>,
    last_recording: Mutex<Option<String>>,
    pending: Mutex<HashMap<u64, (String, oneshot::Sender<Result<Value, String>>)>>,
    sequence: AtomicU64,
    quitting: std::sync::atomic::AtomicBool,
    edge: Mutex<Value>,
}

#[tauri::command]
async fn host_call(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    method: String,
    args: Value,
) -> Result<Value, String> {
    if window.label() != "main" && !(window.label() == quick_note::LABEL && quick_note::allows_host(&method)) && !(notes_shell::is_window(window.label()) && notes_shell::allows_host(&method))
        && !(window.label() == command_search::LABEL && command_search::allows_host(&method)) {
        return Err("This operation belongs to the main window.".into());
    }
    // A page that the host found frameable (host/notes/embed-check.cjs) may load in a frame from now on.
    let embed_check = method == "notes-call" && args.get(0).and_then(Value::as_str) == Some("embedCheck");
    // History may move a microphone recording after transcription. Keep audio paste
    // restricted to the same recording, even when a newer request finishes first.
    let source = if method == "transcribe-file" { args[0]["path"].as_str().map(str::to_owned) } else { None };
    let result = app.state::<Desktop>()
        .bridge
        .call(&app, &method, args)
        .await;
    if let (Some(source), Ok(value)) = (source, &result) {
        if let Some(path) = value["path"].as_str() {
            let desktop = app.state::<Desktop>();
            let mut recording = desktop.last_recording.lock().unwrap();
            if recording.as_ref() == Some(&source) {
                *recording = Some(path.to_owned());
            }
        }
    }
    if embed_check {
        if let Ok(value) = &result {
            if value["frame"] == Value::Bool(true) {
                if let Some(src) = value["src"].as_str() {
                    embeds::approve(src);
                }
            }
        }
    }
    result
}
#[tauri::command]
async fn native_call(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    method: String,
    args: Value,
) -> Result<Value, String> {
    // Every window sets its own size of the page.
    if method == "window-zoom" && (window.label() == "main" || notes_shell::is_window(window.label())) {
        let factor = args[0].as_f64().filter(|factor| (0.5..=2.0).contains(factor)).ok_or("Invalid size.")?;
        return window.set_zoom(factor).map(|_| Value::Null).map_err(|e| e.to_string());
    }
    if window.label() != "main"
        && !(notes_shell::is_window(window.label()) && notes_shell::allows_native(&method))
        && !(text_tools::is_window(window.label()) && matches!(method.as_str(), "text-tools-close" | "text-tools-open" | "text-tools-run" | "text-tools-copy" | "text-tools-recognize"))
        && !(window.label() == quick_note::LABEL && quick_note::allows_native(&method))
        && !(window.label() == command_search::LABEL && command_search::allows_native(&method))
        && !(window.label() == "edge"
            && matches!(method.as_str(), "edge-hover" | "edge-action" | "edge-ready" | "edge-region" | "edge-meeting-action"))
        && !(window.label() == "recording"
            && matches!(method.as_str(), "recording-stop" | "recording-ready"))
    {
        return Err("This operation belongs to the main window.".into());
    }
    #[cfg(target_os = "macos")]
    if method == "background-dictation" {
        return dictation_macos::dispatch(&app, args).await;
    }
    let mut args = args;
    if method == "text-tools-run" {
        args.get_mut(0).and_then(Value::as_object_mut).ok_or("Invalid text request")?.insert("owner".into(),json!(window.label()));
    }
    native::dispatch(&app, &method, args).await
}
#[tauri::command]
fn frontend_reply(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    id: u64,
    value: Value,
    error: Option<String>,
) -> Result<(), String> {
    let pending = app.state::<Desktop>();
    // Replies are scoped to the window requested by the host.
    let mut pending = pending.pending.lock().unwrap();
    if pending
        .get(&id)
        .is_some_and(|(label, _)| label == window.label())
    {
        if let Some((_, send)) = pending.remove(&id) {
            let _ = send.send(error.map_or_else(|| Ok(value), Err));
        }
    }
    Ok(())
}
pub async fn frontend(
    app: &tauri::AppHandle,
    label: &str,
    method: &str,
    args: Value,
) -> Result<Value, String> {
    let state = app.state::<Desktop>();
    let id = state.sequence.fetch_add(1, Ordering::Relaxed);
    let (send, receive) = oneshot::channel();
    state
        .pending
        .lock()
        .unwrap()
        .insert(id, (label.to_owned(), send));
    if let Err(error) = app.emit_to(
        label,
        "desktop-request",
        json!({"id":id,"method":method,"args":args}),
    ) {
        state.pending.lock().unwrap().remove(&id);
        return Err(error.to_string());
    }
    let result = tokio::time::timeout(std::time::Duration::from_secs(180), receive).await;
    state.pending.lock().unwrap().remove(&id);
    result
        .map_err(|_| "Desktop operation timed out.".to_owned())?
        .map_err(|_| "Desktop operation stopped.".to_owned())?
}
#[tauri::command]
async fn desktop_ready(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Invalid startup window.".into());
    }
    // Opened at login: the window waits for the Dock or the tray icon.
    // Tests that need only the notch and the recorder leave the screen and the keyboard to the user.
    if !shell::starts_hidden() && std::env::var_os("LOCALFLOW_TEST_BACKGROUND").is_none() {
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
        window.as_ref().set_focus().map_err(|e| e.to_string())?;
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let result = handle
            .state::<Desktop>()
            .bridge
            .call(&handle, "desktop-ready", json!([]))
            .await;
        if let Err(error) = result {
            let _ = handle.emit_to("main", "host-error", error);
        }
    });
    edge::create(&app)?;
    quick_note::prepare(&app);
    command_search::prepare(&app);
    notes_shell::ready(&app);
    Ok(())
}
#[tauri::command]
async fn save_audio_buffer(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Audio belongs to the main window.".into());
    }
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Send binary audio.".into());
    };
    if bytes.is_empty() || bytes.len() > 512_000_000 {
        return Err("Invalid audio size.".into());
    }
    let extension = request
        .headers()
        .get("x-audio-extension")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("webm")
        .trim_start_matches('.');
    if !["webm", "wav", "mp4", "m4a", "ogg", "mp3", "flac"].contains(&extension) {
        return Err("Unsupported audio type.".into());
    }
    let root = paths::profile()?.join("runtime").join("temp");
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let path = root.join(format!(
        "recording-{}-{}.{}",
        std::process::id(),
        app.state::<Desktop>()
            .sequence
            .fetch_add(1, Ordering::Relaxed),
        extension
    ));
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    let path = path.to_string_lossy().into_owned();
    if request.headers().get("x-audio-source").is_some_and(|v| v == "microphone") {
        *app.state::<Desktop>().last_recording.lock().unwrap() = Some(path.clone());
    }
    Ok(path)
}
fn show(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.as_ref().set_focus();
        let _ = window.emit("window-visibility", true);
    }
}
fn quit(app: tauri::AppHandle) {
    if app
        .state::<Desktop>()
        .quitting
        .swap(true, Ordering::Relaxed)
    {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let result = async {
            quick_note::flush(&app).await?;
            notes_shell::flush(&app).await?;
            frontend(&app, "main", "flush", json!([])).await?;
            app.state::<Desktop>()
                .bridge
                .call(&app, "close", json!([]))
                .await
        }
        .await;
        if let Err(error) = result {
            app.state::<Desktop>()
                .quitting
                .store(false, Ordering::Relaxed);
            show(&app);
            let _ = app.emit_to(
                "main",
                "host-error",
                format!("Could not save before quitting: {error}"),
            );
            return;
        }
        app.state::<Desktop>().bridge.stop();
        app.exit(0);
    });
}
fn main() {
    let mut context = tauri::generate_context!();
    // An explicitly selected profile has its own instance lock (also used by isolated tests).
    if let Some(profile) = std::env::var_os("LOCALFLOW_USER_DATA") {
        use sha2::{Digest, Sha256};
        let path = std::path::PathBuf::from(profile);
        std::fs::create_dir_all(&path).expect("Could not create LocalFlow profile");
        let selected = path
            .canonicalize()
            .expect("Could not resolve LocalFlow profile");
        let normal = paths::default_profile().and_then(|path| path.canonicalize().ok());
        if normal.as_ref() != Some(&selected) {
            let hash = format!(
                "{:x}",
                Sha256::digest(selected.to_string_lossy().to_lowercase().as_bytes())
            );
            context
                .config_mut()
                .identifier
                .push_str(&format!(".profile{}", &hash[..16]));
        }
    }
    let desktop = Desktop {
        bridge: bridge::Bridge::new(),
        last_recording: Mutex::new(None),
        pending: Mutex::new(HashMap::new()),
        sequence: AtomicU64::new(1),
        quitting: std::sync::atomic::AtomicBool::new(false),
        edge: Mutex::new(json!({})),
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, arguments, _| if !notes_shell::open_links(app, arguments) { show(app) }))
        .plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init()).plugin(tauri_plugin_clipboard_manager::init())
        .manage(desktop)
        .register_uri_scheme_protocol("localflow-asset", |_, request| assets::response(request))
        .invoke_handler(tauri::generate_handler![host_call, native_call, frontend_reply, desktop_ready, save_audio_buffer, uploads::upload_note_assets, test_driver::test_reply])
        .setup(|app| {
            let theme = native::theme()?;
            let initialization = format!("window.__LOCALFLOW_THEME={};", serde_json::to_string(&theme)?);
            let preferences:Value=std::fs::read(paths::profile()?.join("ui-settings.json")).ok().and_then(|bytes|serde_json::from_slice(&bytes).ok()).unwrap_or(json!({}));
            let preferences=format!("try{{if(window===window.top&&!localStorage.getItem('localflow.native-settings-migrated')){{for(const[k,v]of Object.entries({preferences}))if(k.startsWith('localflow.')&&typeof v==='string'&&localStorage.getItem(k)===null)localStorage.setItem(k,v);localStorage.setItem('localflow.native-settings-migrated','1');}}}}catch{{}}");
            // Files dropped from Explorer or Finder reach the page as HTML drops; the shell's own handler would take them,
            // and on Windows it stops every drag inside the page as well.
            let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .profile_webview()?
                .title("LocalFlow").inner_size(1240., 860.).min_inner_size(1060., 720.)
                .visible(false).transparent(true).decorations(false).disable_drag_drop_handler().initialization_script(&initialization).initialization_script(&preferences)
                .on_navigation(|url| url.host_str()==Some("tauri.localhost")||url.scheme()=="tauri"||embeds::allowed(url)||(cfg!(debug_assertions)&&matches!(url.host_str(),Some("localhost")|Some("127.0.0.1"))))
                .background_color(tauri::window::Color(0, 0, 0, 0));
            // macOS keeps its own traffic lights over the page instead of LocalFlow's caption buttons.
            #[cfg(target_os = "macos")]
            let builder = builder.decorations(true).shadow(false).title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(15., 18.)).initialization_script(text_context::SELECTION_MENU_SCRIPT);
            let window = builder.build()?;
            // Leave the main HWND rectangular. A custom window region makes Windows paint
            // its caption behind the transparent tabs on focus changes. DWM rounds the corners.
            native::appearance(&window, &theme)?;
            native::microphone(&window)?;
            text_context::install(&window)?;
            embeds::guard_frames(&window)?;
            notes_shell::register();
            notes_shell::open_links(app.handle(), std::env::args().skip(1));
            shell::setup(app.handle())?;
            test_driver::start(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if text_tools::is_window(window.label()) && matches!(event,tauri::WindowEvent::Destroyed) {
                let app=window.app_handle().clone(); let owner=window.label().to_owned();
                tauri::async_runtime::spawn(async move { let _=app.state::<Desktop>().bridge.call(&app,"text-tools-cancel",json!([owner])).await; });
            }
            if window.label() == quick_note::LABEL {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event { api.prevent_close(); let _ = window.emit("quick-note-close", ()); }
                #[cfg(windows)]
                if matches!(event, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)) { quick_note::moved(window.app_handle()); }
            }
            if window.label() == command_search::LABEL && matches!(event, tauri::WindowEvent::Focused(false)) { command_search::blurred(window); }
            if window.label() == command_search::LABEL { if let tauri::WindowEvent::CloseRequested { api, .. } = event { api.prevent_close(); command_search::closed(window); } }
            // Windows reports the change between light and dark to every window that follows the system.
            if matches!(event, tauri::WindowEvent::ThemeChanged(_)) { native::follow_system(window.app_handle()); }
            if notes_shell::is_window(window.label()) {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event { api.prevent_close(); notes_shell::close(window); }
            }
            if window.label() == "main" {
                if matches!(event,tauri::WindowEvent::Moved(_) | tauri::WindowEvent::ScaleFactorChanged { .. }) {
                    // An update on another thread waits for this one while it holds the edge state.
                    let app=window.app_handle().clone();tauri::async_runtime::spawn(async move{let _=edge::update(&app,json!({}));});
                }
                if let tauri::WindowEvent::CloseRequested { api, .. } = event { if !window.state::<Desktop>().quitting.load(Ordering::Relaxed) { api.prevent_close();
                    // Without the tray icon a hidden window on Windows could only come back by starting LocalFlow again.
                    if cfg!(windows) && !shell::tray_on() { let _ = window.minimize(); } else { let _ = window.hide(); let _ = window.emit("window-visibility", false); } } }
                if let tauri::WindowEvent::Focused(true) = event { let _ = window.emit("window-visibility", true); }
                if let tauri::WindowEvent::Focused(false) = event {
                    let app=window.app_handle().clone();tauri::async_runtime::spawn(async move{let _=app.state::<Desktop>().bridge.call(&app,"set-shortcut-capture",json!([false])).await;});
                }
            }
        })
        .build(context).expect("Could not initialize LocalFlow")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { ref api, .. } = event { if !app.state::<Desktop>().quitting.load(Ordering::Relaxed) { api.prevent_exit(); quit(app.clone()); } }
            // Clicking the Dock icon brings a closed window back. The edge panel counts as a visible window, so that flag says nothing about this one.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event { show(app); }
            // A page link that was opened in another program.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { ref urls } = event { notes_shell::open_links(app, urls.iter().map(ToString::to_string)); }
            if let tauri::RunEvent::Exit = event { app.state::<Desktop>().bridge.stop(); }
        });
}
