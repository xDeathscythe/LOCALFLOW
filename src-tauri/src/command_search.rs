// Command search: a small window with the search of Notes that opens above any app with its own shortcut
// (Cmd+Shift+K or Ctrl+Shift+K by default). Pages it opens are shown in the main window.
use serde_json::{json, Value};
use std::sync::{atomic::{AtomicU64, Ordering}, Mutex};
use tauri::{Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use crate::paths::ProfileWebview;
#[cfg(target_os = "macos")]
use crate::panel;

pub const LABEL: &str = "command-search";
const SIZE: (f64, f64) = (700., 470.);
static OPENED: AtomicU64 = AtomicU64::new(0);
static CREATING: Mutex<()> = Mutex::new(());
#[cfg(windows)]
static SHOWN: Mutex<Option<std::time::Instant>> = Mutex::new(None);
#[cfg(windows)]
static PREVIOUS: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

pub fn allows_host(method: &str) -> bool { method.starts_with("notes-") }
pub fn allows_native(method: &str) -> bool {
    matches!(method, "command-search-ready" | "command-search-hide" | "command-search-open" | "command-search-main" | "quick-note-toggle" | "copy-text" | "get-appearance")
}

fn window(app: &tauri::AppHandle) -> Result<WebviewWindow, String> {
    let _creating = CREATING.lock().unwrap();
    if let Some(window) = app.get_webview_window(LABEL) { return Ok(window); }
    let theme = crate::native::theme()?;
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("command.html".into()))
        .profile_webview()?
        .title("LocalFlow search")
        .inner_size(SIZE.0, SIZE.1)
        .visible(false).transparent(true).decorations(false).shadow(true).resizable(false)
        .always_on_top(true).skip_taskbar(true).focused(false).accept_first_mouse(true)
        .initialization_script(format!("window.__LOCALFLOW_THEME={};", json!(theme)))
        .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri" || (cfg!(debug_assertions) && matches!(url.host_str(), Some("localhost") | Some("127.0.0.1"))))
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .build().map_err(|e| e.to_string())?;
    // A panel opens above full-screen apps without taking LocalFlow to the front.
    #[cfg(target_os = "macos")]
    panel::on_main(&window, |window| panel::convert(window, true))?;
    crate::native::appearance(&window, &theme)?;
    Ok(window)
}
/// Loaded shortly after startup, so the first shortcut finds a window that is ready to type in.
pub fn prepare(app: &tauri::AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(4)).await;
        if let Err(error) = window(&app) { eprintln!("Command search: {error}"); }
    });
}
pub fn appearance(app: &tauri::AppHandle, theme: &str) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    let _ = crate::native::appearance(&window, theme);
    let _ = window.emit("appearance", theme);
}

/// Centered on the display under the pointer, a little above the middle like other launchers.
fn place(app: &tauri::AppHandle, window: &WebviewWindow) -> Result<(), String> {
    let (x, y) = crate::text_tools::point(app);
    let monitor = app.available_monitors().map_err(|e| e.to_string())?.into_iter().find(|monitor| {
        let (position, size) = (monitor.position(), monitor.size());
        x >= position.x && x < position.x + size.width as i32 && y >= position.y && y < position.y + size.height as i32
    }).or(app.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return Ok(()) };
    let (area, scale) = (monitor.work_area(), monitor.scale_factor());
    let (width, height) = ((SIZE.0 * scale) as i32, (SIZE.1 * scale) as i32);
    let left = area.position.x + (area.size.width as i32 - width) / 2;
    let top = area.position.y + ((area.size.height as i32 - height) / 4).max(0);
    window.set_size(tauri::PhysicalSize::new(width as u32, height as u32)).map_err(|e| e.to_string())?;
    window.set_position(PhysicalPosition::new(left, top)).map_err(|e| e.to_string())
}
fn show(app: &tauri::AppHandle, window: &WebviewWindow) -> Result<(), String> {
    if !window.is_visible().map_err(|e| e.to_string())? { place(app, window)?; }
    let opened = OPENED.fetch_add(1, Ordering::Relaxed) + 1;
    #[cfg(windows)]
    { *SHOWN.lock().unwrap() = Some(std::time::Instant::now()); }
    #[cfg(target_os = "macos")]
    panel::on_main(window, panel::focus)?;
    #[cfg(not(target_os = "macos"))]
    {
        #[cfg(windows)]
        unsafe {
            let (foreground, own) = (windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow(), window.hwnd().map_err(|e| e.to_string())?);
            if foreground != own { PREVIOUS.store(foreground.0 as isize, Ordering::Relaxed); }
        }
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
        window.as_ref().set_focus().map_err(|e| e.to_string())?;
    }
    window.emit("command-search-open", opened).map_err(|e| e.to_string())
}
/// Hides the window. `back` gives the keyboard to the app that had it before; opening a page goes to LocalFlow instead.
fn hide(window: &WebviewWindow, back: bool) -> Result<(), String> {
    if !window.is_visible().map_err(|e| e.to_string())? { return Ok(()); }
    window.hide().map_err(|e| e.to_string())?;
    let _ = window.emit("command-search-closed", ());
    #[cfg(windows)]
    if back {
        use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};
        let previous = HWND(PREVIOUS.load(Ordering::Relaxed) as _);
        unsafe { if IsWindow(Some(previous)).as_bool() && IsWindowVisible(previous).as_bool() { let _ = SetForegroundWindow(previous); } }
    }
    // macOS: the panel never activated LocalFlow, so the app below keeps the keyboard when it leaves.
    #[cfg(not(windows))]
    let _ = back;
    Ok(())
}
/// Closing the window only hides it.
pub fn closed(window: &tauri::Window) {
    if let Some(window) = window.app_handle().get_webview_window(LABEL) { let _ = hide(&window, false); }
}
/// The window goes away when another window gets the keyboard, like a launcher.
pub fn blurred(window: &tauri::Window) {
    let Some(window) = window.app_handle().get_webview_window(LABEL) else { return };
    // Opened from the tray, the closing tray menu passes the keyboard on for a moment; that is nobody clicking elsewhere.
    #[cfg(windows)]
    if SHOWN.lock().unwrap().is_some_and(|shown| shown.elapsed() < std::time::Duration::from_millis(400)) {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(120));
            if window.is_visible().unwrap_or(false) && !window.is_focused().unwrap_or(true) { let _ = window.set_focus(); let _ = window.as_ref().set_focus(); }
        });
        return;
    }
    let _ = hide(&window, false);
}

pub fn dispatch(app: &tauri::AppHandle, method: &str, value: &Value) -> Result<Value, String> {
    let window = window(app)?;
    let visible = window.is_visible().map_err(|e| e.to_string())?;
    match method {
        "command-search-toggle" => {
            if visible && window.is_focused().map_err(|e| e.to_string())? { hide(&window, true)?; } else { show(app, &window)?; }
        }
        // The page asks once it listens, in case the shortcut came before it was loaded.
        "command-search-ready" => return Ok(if visible { json!(OPENED.load(Ordering::Relaxed)) } else { Value::Null }),
        "command-search-hide" => hide(&window, true)?,
        // A page, "page#block-x", or one of the places of Notes (view:new, view:inbox, view:search).
        "command-search-open" => {
            let target = value["ref"].as_str().filter(|text| text.len() <= 300).ok_or("Invalid page.")?;
            hide(&window, false)?;
            crate::notes_shell::open(app, target);
        }
        "command-search-main" => { hide(&window, false)?; crate::show(app); }
        _ => return Err("Unknown search operation.".into()),
    }
    Ok(Value::Null)
}
