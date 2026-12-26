use serde_json::{json, Value};
use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use crate::paths::ProfileWebview;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;

const THEMES: [&str; 4] = ["dark", "light", "static-black", "static-white"];
/// The saved choice: one of the four themes or "system".
pub fn choice() -> Result<String, String> {
    let file = crate::paths::profile()?.join("appearance.json");
    Ok(std::fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .and_then(|value| value["theme"].as_str().map(str::to_owned))
        .filter(|theme| theme == "system" || THEMES.contains(&theme.as_str()))
        .unwrap_or("dark".into()))
}
/// The theme the windows show: "system" becomes the dark or light glass of the system's choice.
pub fn theme() -> Result<String, String> {
    let choice = choice()?;
    Ok(if choice == "system" { if crate::shell::system::light() { "light".into() } else { "dark".into() } } else { choice })
}
static SHOWN: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
/// Every window takes the theme at once.
pub fn apply(app: &tauri::AppHandle, theme: &str) -> Result<(), String> {
    *SHOWN.lock().unwrap() = theme.to_owned();
    appearance(&app.get_webview_window("main").ok_or("Main window unavailable")?, theme)?;
    let _ = tauri::Emitter::emit_to(app, "main", "appearance", theme);
    crate::edge::update(app, json!({"theme":theme}))?;
    crate::quick_note::appearance(app, theme);
    crate::notes_shell::theme(app, theme);
    crate::command_search::appearance(app, theme);
    Ok(())
}
/// The system changed between light and dark.
pub fn follow_system(app: &tauri::AppHandle) {
    if choice().ok().as_deref() != Some("system") { return; }
    let Ok(theme) = theme() else { return };
    if *SHOWN.lock().unwrap() == theme { return; }
    if let Err(error) = apply(app, &theme) { eprintln!("Theme: {error}"); }
}
pub fn appearance(window: &WebviewWindow, theme: &str) -> Result<(), String> {
    let glass = matches!(theme, "dark" | "light");
    let light = matches!(theme, "light" | "static-white");
    window
        .set_background_color(Some(if glass {
            tauri::window::Color(0, 0, 0, 0)
        } else if light {
            tauri::window::Color(255, 255, 255, 255)
        } else {
            tauri::window::Color(0, 0, 0, 255)
        }))
        .map_err(|e| e.to_string())?;
    // Same material as the earlier macOS app: under-window vibrancy that stays active when unfocused.
    // The vibrancy follows the app appearance, so it is pinned to LocalFlow's palette like the earlier app did.
    #[cfg(target_os = "macos")]
    window
        .set_theme(Some(if light { tauri::Theme::Light } else { tauri::Theme::Dark }))
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    window
        .set_effects(glass.then(|| {
            tauri::window::EffectsBuilder::new()
                .effect(tauri::window::Effect::UnderWindowBackground)
                .state(tauri::window::EffectState::Active)
                .build()
        }))
        .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
            DWMWCP_ROUND,
        };
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        let dark = i32::from(!light);
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const _ as _,
            4,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &DWMWCP_ROUND as *const _ as _,
            4,
        );
        acrylic(hwnd, glass, 0x01000000)?;
    }
    Ok(())
}
// Blurs what is behind the whole window. Its region does not cut the blur.
#[cfg(windows)]
pub unsafe fn acrylic(hwnd: windows::Win32::Foundation::HWND, glass: bool, color: u32) -> Result<(), String> {
    #[repr(C)]
    struct Accent {
        state: i32,
        flags: i32,
        color: u32,
        animation: i32,
    }
    #[repr(C)]
    struct Composition {
        attribute: i32,
        data: *mut std::ffi::c_void,
        size: usize,
    }
    let mut accent = Accent {
        state: if glass { 4 } else { 0 },
        flags: 0,
        color,
        animation: 0,
    };
    let composition = Composition {
        attribute: 19,
        data: &mut accent as *mut _ as _,
        size: std::mem::size_of::<Accent>(),
    };
    use windows::{
        core::{s, w},
        Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress},
    };
    if let Ok(module) = GetModuleHandleW(w!("user32.dll")) {
        if let Some(address) = GetProcAddress(module, s!("SetWindowCompositionAttribute")) {
            let set: unsafe extern "system" fn(
                windows::Win32::Foundation::HWND,
                *const Composition,
            ) -> i32 = std::mem::transmute(address);
            if set(hwnd, &composition) == 0 {
                return Err("Could not apply the Windows window material.".into());
            }
        }
    }
    Ok(())
}
fn text(value: &Value) -> Result<&str, String> {
    value
        .as_str()
        .filter(|v| v.len() <= 2_000_000)
        .ok_or("Invalid text.".into())
}
/** Whether a WebView2 permission request comes from LocalFlow's own page (http://tauri.localhost), not from an embed. */
#[cfg(windows)]
unsafe fn own_page(args: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2PermissionRequestedEventArgs) -> windows::core::Result<bool> {
    let mut raw = windows::core::PWSTR::null();
    args.Uri(&mut raw)?;
    let uri = raw.to_string().unwrap_or_default();
    windows::Win32::System::Com::CoTaskMemFree(Some(raw.0 as _));
    Ok(tauri::Url::parse(&uri).is_ok_and(|url| url.host_str() == Some("tauri.localhost")))
}
/** Windows of single pages: their place editors may ask for the position; everything else keeps WebView2's default. */
#[cfg_attr(not(windows), allow(unused_variables))]
pub fn location_permission(window: &WebviewWindow) -> Result<(), String> {
    #[cfg(windows)]
    window
        .with_webview(|platform| unsafe {
            use webview2_com::{Microsoft::Web::WebView2::Win32::*, PermissionRequestedEventHandler};
            let configure = || -> windows::core::Result<()> {
                let view = platform.controller().CoreWebView2()?;
                let handler = PermissionRequestedEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        let mut kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
                        args.PermissionKind(&mut kind)?;
                        if kind == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION {
                            args.SetState(if own_page(&args)? { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })?;
                        }
                    }
                    Ok(())
                }));
                let mut token = 0;
                view.add_PermissionRequested(&handler, &mut token)?;
                Ok(())
            };
            if let Err(error) = configure() {
                eprintln!("Location permission setup: {error}");
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}
// macOS: WKWebView grants page microphone requests by default; the system asks once for the app.
#[cfg_attr(not(windows), allow(unused_variables))]
pub fn microphone(window: &WebviewWindow) -> Result<(), String> {
    #[cfg(windows)]
    window
        .with_webview(|platform| unsafe {
            use webview2_com::{
                Microsoft::Web::WebView2::Win32::*, PermissionRequestedEventHandler,
            };
            let configure = || -> windows::core::Result<()> {
                let view = platform.controller().CoreWebView2()?;
                let handler = PermissionRequestedEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        let mut kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
                        args.PermissionKind(&mut kind)?;
                        // The position for "Current location" of places, asked by LocalFlow's own page, never by a frame.
                        let own = kind == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION && own_page(&args)?;
                        args.SetState(if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE || own {
                            COREWEBVIEW2_PERMISSION_STATE_ALLOW
                        } else {
                            COREWEBVIEW2_PERMISSION_STATE_DENY
                        })?;
                    }
                    Ok(())
                }));
                let mut token = 0;
                view.add_PermissionRequested(&handler, &mut token)?;
                Ok(())
            };
            if let Err(error) = configure() {
                eprintln!("Microphone permission setup: {error}");
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}
pub async fn dispatch(app: &tauri::AppHandle, method: &str, args: Value) -> Result<Value, String> {
    let first = &args[0];
    match method {
        "text-tools-selection" | "text-tools-open" | "text-tools-close" | "text-tools-run" | "text-tools-copy" | "text-tools-recognize" => crate::text_tools::dispatch(app, method, first.clone()).await,
        "spell-check" | "spell-learn" => crate::spelling::dispatch(app, method, first).await,
        "location-current" => crate::location::current(app).await,
        "get-appearance" => Ok(json!(theme()?)),
        "get-appearance-choice" => Ok(json!(choice()?)),
        "set-appearance" => {
            let choice = text(first)?;
            if choice != "system" && !THEMES.contains(&choice) {
                return Err("Unknown appearance theme.".into());
            }
            let root = crate::paths::profile()?;
            std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
            let temporary = root.join("appearance.json.tmp");
            std::fs::write(&temporary, json!({"theme":choice}).to_string())
                .map_err(|e| e.to_string())?;
            std::fs::rename(temporary, root.join("appearance.json")).map_err(|e| e.to_string())?;
            let theme = theme()?;
            apply(app, &theme)?;
            Ok(json!(theme))
        }
        "window-minimize" => {
            app.get_webview_window("main")
                .ok_or("Window unavailable")?
                .minimize()
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "window-maximize" => {
            let window = app.get_webview_window("main").ok_or("Window unavailable")?;
            if window.is_maximized().map_err(|e| e.to_string())? {
                window.unmaximize()
            } else {
                window.maximize()
            }
            .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "window-hide" => {
            let window = app.get_webview_window("main").ok_or("Window unavailable")?;
            window.hide().map_err(|e| e.to_string())?;
            tauri::Emitter::emit(&window, "window-visibility", false).map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "application-quit" => {
            crate::quit(app.clone());
            Ok(Value::Null)
        }
        "open-dialog" | "save-dialog" if crate::test_driver::enabled() => {
            // The window test answers dialogs itself; nothing opens on the screen.
            crate::test_driver::dialog().ok_or_else(|| "The test gave no answer for this dialog.".into())
        }
        "open-dialog" => {
            let app = app.clone();
            let value = first.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let mut picker = app
                    .dialog()
                    .file()
                    .set_title(value["title"].as_str().unwrap_or("Choose file"));
                let extensions: Vec<&str> = value["extensions"]
                    .as_array()
                    .map(|values| values.iter().filter_map(Value::as_str).collect())
                    .unwrap_or_default();
                if !extensions.is_empty() {
                    picker = picker.add_filter("Files", &extensions);
                }
                let files = if value["directory"] == true {
                    picker.blocking_pick_folder().into_iter().collect()
                } else if value["multiple"] == true {
                    picker.blocking_pick_files().unwrap_or_default()
                } else {
                    picker.blocking_pick_file().into_iter().collect::<Vec<_>>()
                };
                Ok(json!(files
                    .into_iter()
                    .filter_map(|file| file.into_path().ok())
                    .collect::<Vec<_>>()))
            })
            .await
            .map_err(|e| e.to_string())?
        }
        "select-audio-file" => {
            let value = Box::pin(dispatch(app, "open-dialog", json!([{"title":"Choose audio","extensions":["wav","mp3","m4a","mp4","webm","ogg","aac","flac"]}]))).await?;
            Ok(value[0].clone())
        }
        "save-dialog" => {
            let app = app.clone();
            let value = first.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let mut picker = app
                    .dialog()
                    .file()
                    .set_title(value["title"].as_str().unwrap_or("Save file"))
                    .set_file_name(value["defaultName"].as_str().unwrap_or("LocalFlow"));
                let extensions: Vec<&str> = value["extensions"]
                    .as_array()
                    .map(|values| values.iter().filter_map(Value::as_str).collect())
                    .unwrap_or_default();
                if !extensions.is_empty() {
                    picker = picker.add_filter("Files", &extensions);
                }
                Ok(picker
                    .blocking_save_file()
                    .and_then(|file| file.into_path().ok())
                    .map(|p| json!(p))
                    .unwrap_or(Value::Null))
            })
            .await
            .map_err(|e| e.to_string())?
        }
        "confirm-model" => {
            let app = app.clone();
            let model = text(first)?.to_owned();
            tauri::async_runtime::spawn_blocking(move || Ok(json!(app.dialog().message(format!("{model} is not installed. Download this model now? The current model remains selected if you cancel.")).title("Download transcription model").buttons(MessageDialogButtons::OkCancel).blocking_show()))).await.map_err(|e| e.to_string())?
        }
        "prepare-paste" => Ok(json!(crate::paste::prepare(text(first)?)?)),
        "finish-paste" => {
            crate::paste::finish(first.as_u64().ok_or("Missing clipboard change number.")?, args[1] == true)?;
            Ok(Value::Null)
        }
        #[cfg(target_os = "macos")]
        "input-settings" => {
            let pane = match text(first)? {
                "listen" => "Privacy_ListenEvent",
                "post" => "Privacy_Accessibility",
                _ => return Err("Unknown input permission.".into()),
            };
            app.opener().open_url(format!("x-apple.systempreferences:com.apple.preference.security?{pane}"), None::<&str>)
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "copy-text" => {
            app.clipboard()
                .write_text(text(first)?)
                .map_err(|e| e.to_string())?;
            Ok(json!(true))
        }
        #[cfg(windows)]
        "copy-audio" => {
            use clipboard_win::{options::DoClear, raw::set_file_list_with, Clipboard};
            let path = text(first)?;
            let desktop = app.state::<crate::Desktop>();
            let recording = desktop.last_recording.lock().unwrap();
            if recording.as_deref() != Some(path)
                || !std::fs::symlink_metadata(path).is_ok_and(|file| file.is_file() && file.len() > 0)
            {
                return Err("The last recording is unavailable. Record a new clip.".into());
            }
            let _clipboard = Clipboard::new_attempts(10).map_err(|e| e.to_string())?;
            set_file_list_with(&[path], DoClear).map_err(|e| e.to_string())?;
            Ok(json!(clipboard_win::seq_num().ok_or("Cannot verify the clipboard.")?))
        }
        "open-url" => {
            let url = text(first)?;
            if !["https:", "http:", "mailto:", "tel:"]
                .iter()
                .any(|prefix| url.starts_with(prefix))
            {
                return Err("Unsupported link.".into());
            }
            app.opener()
                .open_url(url, None::<&str>)
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "open-path" => {
            app.opener()
                .open_path(text(first)?, None::<&str>)
                .map_err(|e| e.to_string())?;
            Ok(json!(""))
        }
        "reveal-path" => {
            app.opener()
                .reveal_item_in_dir(text(first)?)
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "capture-screen" => crate::capture::capture(app, first),
        "print-pdf" => crate::pdf::export(app, first.clone()).await,
        "cleanup-transport" => {
            if app.get_webview_window("cleanup").is_none() {
                let desktop = app.state::<crate::Desktop>();
                let id = desktop
                    .sequence
                    .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                let (send, receive) = tokio::sync::oneshot::channel();
                desktop
                    .pending
                    .lock()
                    .unwrap()
                    .insert(id, ("cleanup".into(), send));
                let initialization = format!("window.__LOCALFLOW_READY_ID={id};");
                let result = WebviewWindowBuilder::new(
                    app,
                    "cleanup",
                    WebviewUrl::App("cleanup.html".into()),
                )
                .profile_webview()?
                .visible(false)
                .initialization_script(initialization)
                .build();
                if let Err(error) = result {
                    desktop.pending.lock().unwrap().remove(&id);
                    return Err(error.to_string());
                }
                let ready = tokio::time::timeout(std::time::Duration::from_secs(20), receive).await;
                desktop.pending.lock().unwrap().remove(&id);
                ready
                    .map_err(|_| "Could not initialize cleanup transport")?
                    .map_err(|e| e.to_string())??;
            }
            crate::frontend(app, "cleanup", text(first)?, args[1].clone()).await
        }
        "cleanup-close" => {
            if let Some(window) = app.get_webview_window("cleanup") {
                window.close().map_err(|e| e.to_string())?;
            }
            Ok(Value::Null)
        }
        "recording-stop" => {
            let stop_meeting = {
                let desktop = app.state::<crate::Desktop>();
                let state = desktop.edge.lock().unwrap();
                state["recording"] != true && state["starting"] != true && state["meeting"]["active"].is_object()
            };
            if stop_meeting {
                return app.state::<crate::Desktop>().bridge.call(app, "meeting-call", json!(["stop", {}])).await;
            }
            tauri::Emitter::emit_to(app, "main", "recording-overlay-stop", ())
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "recording-ready" => {
            crate::edge::ready(app, "recording")?;
            Ok(Value::Null)
        }
        "notes-window" | "notes-badge" | "notes-notify" | "notes-files" => crate::notes_shell::dispatch(app, method, first),
        "meeting-call" => crate::meeting::dispatch(app, first.clone()).await,
        "edge-meeting-action" => {
            let action = first["action"].as_str().ok_or("Choose a meeting action.")?;
            if !["accept", "decline", "pause", "resume", "stop", "open-note", "mute", "offer", "dismiss"].contains(&action) {
                return Err("Unknown meeting action.".into());
            }
            if action == "open-note" { crate::show(app); }
            app.state::<crate::Desktop>().bridge.call(app, "meeting-call", json!([action, first])).await
        }
        "command-search-toggle" | "command-search-ready" | "command-search-hide" | "command-search-open" | "command-search-main" => crate::command_search::dispatch(app, method, first),
        "shell-settings" | "shell-tray" | "shell-tray-title" | "shell-login" | "tray-events" => crate::shell::dispatch(app, method, first),
        "quick-note-toggle" | "quick-note-ready" | "quick-note-release" | "quick-note-hide" | "quick-note-reveal" | "quick-note-shape" => crate::quick_note::dispatch(app, method, first),
        "get-edge-settings" | "set-edge-settings" | "edge-ready" | "edge-hover" | "edge-action"
        | "overlay-state" | "agent-state" | "meeting-state" | "edge-region" => crate::edge::dispatch(app, method, first),
        _ => Err("Unknown desktop operation.".into()),
    }
}
