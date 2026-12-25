// The floating note: one window that opens above every app, edits a page of the normal Notes store and stays loaded.
use serde_json::{json, Value};
use std::sync::{atomic::{AtomicBool, AtomicU64, Ordering}, Mutex};
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use crate::paths::ProfileWebview;
#[cfg(target_os = "macos")]
use crate::panel;

pub const LABEL: &str = "quick-note";
// Transparent space around the note for its shadow and the overshoot of the opening spring (src/styles/quick-note.css).
const MARGIN: f64 = 10.;
#[cfg(target_os = "macos")]
const RADIUS: f64 = 14.;
const SIZE: (f64, f64) = (440. + 2. * MARGIN, 380. + 2. * MARGIN);
const MIN_SIZE: (f64, f64) = (320. + 2. * MARGIN, 220. + 2. * MARGIN);
// Numbers each opening, so the end of an earlier closing movement cannot hide a note that was opened again.
static OPENED: AtomicU64 = AtomicU64::new(0);
static CREATING: Mutex<()> = Mutex::new(());
static GLASS: AtomicBool = AtomicBool::new(false);
#[cfg(windows)]
static PREVIOUS: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

pub fn allows_host(method: &str) -> bool {
    matches!(method, "notes-list" | "notes-read" | "notes-create" | "notes-save" | "notes-pick-assets" | "notes-open-asset")
        || method.starts_with("notes-database")
}
pub fn allows_native(method: &str) -> bool {
    matches!(method, "quick-note-ready" | "quick-note-release" | "quick-note-hide" | "quick-note-reveal" | "quick-note-shape" | "copy-text" | "open-url")
}

fn window(app: &tauri::AppHandle) -> Result<WebviewWindow, String> {
    let _creating = CREATING.lock().unwrap();
    if let Some(window) = app.get_webview_window(LABEL) { return Ok(window); }
    let theme = crate::native::theme()?;
    let script = serde_json::to_string(&theme).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    let platform = if app.get_webview_window("main").is_some_and(|main| glass::rounds(&main)) { "windows" } else { "windows-square" };
    #[cfg(not(windows))]
    let platform = std::env::consts::OS;
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("note.html".into()))
        .profile_webview()?
        .title("LocalFlow note")
        .inner_size(SIZE.0, SIZE.1)
        .min_inner_size(MIN_SIZE.0, MIN_SIZE.1)
        .visible(false).transparent(true).decorations(false).shadow(false).resizable(true)
        .always_on_top(true).skip_taskbar(true).focused(false).accept_first_mouse(true)
        .initialization_script(format!("window.__LOCALFLOW_THEME={script};window.__LOCALFLOW_PLATFORM=\"{platform}\";"))
        .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri" || (cfg!(debug_assertions) && matches!(url.host_str(), Some("localhost") | Some("127.0.0.1"))))
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .build().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    panel::on_main(&window, |window| panel::convert(window, true))?;
    set_glass(&window, &theme)?;
    if let Some((position, size)) = saved(app) {
        window.set_size(size).map_err(|e| e.to_string())?;
        window.set_position(position).map_err(|e| e.to_string())?;
    }
    Ok(window)
}
// Loaded shortly after startup, so the first shortcut opens a note that is ready to type in.
pub fn prepare(app: &tauri::AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
        if let Err(error) = window(&app) { eprintln!("Quick note: {error}"); }
    });
}
pub async fn flush(app: &tauri::AppHandle) -> Result<(), String> {
    // A hidden note has nothing left to save.
    if app.get_webview_window(LABEL).is_some_and(|window| window.is_visible().unwrap_or(false)) {
        crate::frontend(app, LABEL, "flush", json!([])).await?;
    }
    Ok(())
}

fn settings() -> Result<std::path::PathBuf, String> { Ok(crate::paths::profile()?.join("quick-note.json")) }
fn saved(app: &tauri::AppHandle) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
    let value: Value = serde_json::from_slice(&std::fs::read(settings().ok()?).ok()?).ok()?;
    let number = |name: &str| value[name].as_f64().filter(|number| number.is_finite());
    let position = PhysicalPosition::new(number("x")? as i32, number("y")? as i32);
    let (width, height) = (number("width")?.clamp(MIN_SIZE.0, 4000.), number("height")?.clamp(MIN_SIZE.1, 4000.));
    let scale = monitor_at(app, position.x, position.y)?.scale_factor();
    Some((position, PhysicalSize::new((width * scale) as u32, (height * scale) as u32)))
}
fn save_place(window: &WebviewWindow) -> Result<(), String> {
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let position = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.inner_size().map_err(|e| e.to_string())?.to_logical::<f64>(scale);
    let value = json!({"x":position.x,"y":position.y,"width":size.width,"height":size.height}).to_string();
    let file = settings()?;
    if std::fs::read_to_string(&file).is_ok_and(|current| current == value) { return Ok(()); }
    let temporary = file.with_extension("json.tmp");
    std::fs::write(&temporary, value).map_err(|e| e.to_string())?;
    std::fs::rename(temporary, file).map_err(|e| e.to_string())
}
fn monitor_at(app: &tauri::AppHandle, x: i32, y: i32) -> Option<tauri::Monitor> {
    app.available_monitors().ok()?.into_iter().find(|monitor| {
        let (position, size) = (monitor.position(), monitor.size());
        x >= position.x && x < position.x + size.width as i32 && y >= position.y && y < position.y + size.height as i32
    })
}
// The note keeps its place on the display under the pointer, and otherwise opens at its top right, beside the notch.
fn place(app: &tauri::AppHandle, window: &WebviewWindow) -> Result<(), String> {
    let (x, y) = crate::text_tools::point(app);
    let Some(monitor) = monitor_at(app, x, y).or(app.primary_monitor().ok().flatten()) else { return Ok(()) };
    let position = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let area = monitor.work_area();
    let center = (position.x + size.width as i32 / 2, position.y + 40);
    let inside = center.0 > area.position.x && center.0 < area.position.x + area.size.width as i32
        && center.1 > area.position.y && center.1 < area.position.y + area.size.height as i32;
    if inside && (OPENED.load(Ordering::Relaxed) > 0 || settings()?.is_file()) { return Ok(()); }
    let scale = monitor.scale_factor();
    window.set_position(PhysicalPosition::new(
        area.position.x + area.size.width as i32 - size.width as i32 - (34. * scale) as i32,
        area.position.y + (14. * scale) as i32,
    )).map_err(|e| e.to_string())
}

fn show(app: &tauri::AppHandle, window: &WebviewWindow) -> Result<(), String> {
    if !window.is_visible().map_err(|e| e.to_string())? { place(app, window)?; }
    let opened = OPENED.fetch_add(1, Ordering::Relaxed) + 1;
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
    window.emit("quick-note-open", opened).map_err(|e| e.to_string())
}
// Closing starts by handing the keyboard back; the note then folds away without it.
fn release(window: &WebviewWindow) -> Result<(), String> {
    if !window.is_focused().map_err(|e| e.to_string())? { return Ok(()); }
    #[cfg(target_os = "macos")]
    panel::on_main(window, panel::release)?;
    #[cfg(windows)]
    unsafe {
        use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};
        let previous = HWND(PREVIOUS.load(Ordering::Relaxed) as _);
        if IsWindow(Some(previous)).as_bool() && IsWindowVisible(previous).as_bool() { let _ = SetForegroundWindow(previous); }
    }
    Ok(())
}

// The glass of the main window's sidebar, only behind the note itself. The static themes are solid and have none.
fn set_glass(window: &WebviewWindow, theme: &str) -> Result<(), String> {
    GLASS.store(matches!(theme, "dark" | "light"), Ordering::Relaxed);
    #[cfg(target_os = "macos")]
    window.with_webview(|webview| glass::install(webview.inner(), GLASS.load(Ordering::Relaxed))).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
        let (target, light) = (window.clone(), GLASS.load(Ordering::Relaxed).then_some(theme == "light"));
        window.run_on_main_thread(move || { if let Err(error) = glass::theme(&target, light) { eprintln!("Quick note glass: {error}"); } }).map_err(|e| e.to_string())?;
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    let _ = window;
    Ok(())
}
// Windows: the glass is a separate window, so it moves along when the note is dragged or resized.
#[cfg(windows)]
pub fn moved(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) { if let Err(error) = glass::follow(&window) { eprintln!("Quick note glass: {error}"); } }
}
pub fn appearance(app: &tauri::AppHandle, theme: &str) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    if let Err(error) = set_glass(&window, theme) { eprintln!("Quick note glass: {error}"); }
    let _ = window.emit("appearance", theme);
}
// The page moves the note with its springs; the glass follows the same scale and opacity.
fn shape(window: &WebviewWindow, scale: f64, opacity: f64) -> Result<(), String> {
    if !GLASS.load(Ordering::Relaxed) { return Ok(()); }
    #[cfg(target_os = "macos")]
    window.run_on_main_thread(move || glass::shape(scale, opacity)).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
        let target = window.clone();
        window.run_on_main_thread(move || { if let Err(error) = glass::shape(&target, scale, opacity) { eprintln!("Quick note glass: {error}"); } }).map_err(|e| e.to_string())?;
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    let _ = (window, scale, opacity);
    Ok(())
}

pub fn dispatch(app: &tauri::AppHandle, method: &str, value: &Value) -> Result<Value, String> {
    let window = window(app)?;
    let visible = window.is_visible().map_err(|e| e.to_string())?;
    match method {
        // A note that is open behind another window's focus is brought forward first.
        "quick-note-toggle" => {
            if visible && window.is_focused().map_err(|e| e.to_string())? { window.emit("quick-note-close", ()).map_err(|e| e.to_string())?; }
            else { show(app, &window)?; }
        }
        // The page asks once it listens, in case the shortcut came before it was loaded.
        "quick-note-ready" => return Ok(if visible { json!(OPENED.load(Ordering::Relaxed)) } else { Value::Null }),
        "quick-note-release" => release(&window)?,
        "quick-note-hide" => {
            if value.as_u64() == Some(OPENED.load(Ordering::Relaxed)) {
                window.hide().map_err(|e| e.to_string())?;
                shape(&window, 1., 0.)?;
                if let Err(error) = save_place(&window) { eprintln!("Quick note position: {error}"); }
            }
        }
        "quick-note-shape" => {
            let number = |name: &str, range: std::ops::RangeInclusive<f64>| value[name].as_f64().filter(|number| range.contains(number)).ok_or("Invalid note shape.");
            shape(&window, number("scale", 0.5..=1.2)?, number("opacity", 0.0..=1.0)?)?;
        }
        "quick-note-reveal" => {
            let id = value.as_str().filter(|id| id.len() <= 100).ok_or("Invalid note.")?;
            crate::show(app);
            app.emit_to("main", "open-note", id).map_err(|e| e.to_string())?;
        }
        _ => return Err("Unknown note operation.".into()),
    }
    Ok(Value::Null)
}

#[cfg(target_os = "macos")]
mod glass {
    use super::{MARGIN, RADIUS};
    use objc2::{rc::Retained, runtime::Bool, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::*;
    use objc2_foundation::{NSEdgeInsets, NSPoint, NSRect, NSSize};
    use std::cell::RefCell;
    thread_local! { static VIEW: RefCell<Option<Retained<NSVisualEffectView>>> = const { RefCell::new(None) }; }

    // Only the alpha of the mask counts. The middle stretches, so the corners keep their radius.
    fn mask() -> Retained<NSImage> {
        let side = 2. * RADIUS + 1.;
        let draw = block2::RcBlock::new(|area: NSRect| {
            NSColor::blackColor().setFill();
            NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(area, RADIUS, RADIUS).fill();
            Bool::YES
        });
        let image = NSImage::imageWithSize_flipped_drawingHandler(NSSize::new(side, side), false, &draw);
        image.setCapInsets(NSEdgeInsets { top: RADIUS, left: RADIUS, bottom: RADIUS, right: RADIUS });
        image.setResizingMode(NSImageResizingMode::Stretch);
        image
    }
    pub fn install(webview: *mut std::ffi::c_void, visible: bool) {
        // Tauri passes its live web view and runs this on the main thread.
        let webview = unsafe { &*(webview as *const NSView) };
        let (Some(main), Some(parent)) = (MainThreadMarker::new(), unsafe { webview.superview() }) else { return };
        VIEW.with_borrow_mut(|view| {
            let view = view.get_or_insert_with(|| {
                let view = NSVisualEffectView::initWithFrame(NSVisualEffectView::alloc(main), parent.bounds());
                view.setMaterial(NSVisualEffectMaterial::UnderWindowBackground);
                view.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
                view.setState(NSVisualEffectState::Active);
                view.setMaskImage(Some(&mask()));
                view.setAlphaValue(0.);
                view.setAutoresizingMask(NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable);
                parent.addSubview_positioned_relativeTo(&view, NSWindowOrderingMode::Below, Some(webview));
                view
            });
            view.setHidden(!visible);
        });
    }
    // The note scales from its top right corner, see src/styles/quick-note.css.
    pub fn shape(scale: f64, opacity: f64) {
        VIEW.with_borrow(|view| {
            let Some((view, parent)) = view.as_ref().and_then(|view| Some((view, unsafe { view.superview() }?))) else { return };
            let area = parent.bounds();
            let size = NSSize::new((area.size.width - 2. * MARGIN) * scale, (area.size.height - 2. * MARGIN) * scale);
            let y = if parent.isFlipped() { MARGIN } else { area.size.height - MARGIN - size.height };
            view.setFrame(NSRect::new(NSPoint::new(area.size.width - MARGIN - size.width, y), size));
            view.setAlphaValue(opacity);
        });
    }
}
// Windows blurs only whole windows and ignores their region, so the glass is a window of its own under the note.
// It never takes input or focus.
#[cfg(windows)]
mod glass {
    use super::MARGIN;
    use std::sync::Mutex;
    use windows::{core::w, Win32::{Foundation::*, Graphics::Dwm::*, System::LibraryLoader::GetModuleHandleW, UI::WindowsAndMessaging::*}};

    struct Glass { window: isize, light: Option<bool>, scale: f64, opacity: f64 }
    static GLASS: Mutex<Glass> = Mutex::new(Glass { window: 0, light: None, scale: 1., opacity: 0. });

    // Windows 10 cannot round the glass, so the page keeps square corners there.
    pub fn rounds(window: &tauri::WebviewWindow) -> bool {
        window.hwnd().is_ok_and(|hwnd| unsafe { round(hwnd) })
    }
    unsafe fn round(hwnd: HWND) -> bool {
        DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &DWMWCP_ROUND as *const _ as _, 4).is_ok()
    }
    unsafe extern "system" fn procedure(hwnd: HWND, message: u32, wide: WPARAM, long: LPARAM) -> LRESULT {
        DefWindowProcW(hwnd, message, wide, long)
    }
    unsafe fn create() -> windows::core::Result<HWND> {
        let instance = GetModuleHandleW(None)?.into();
        let class = WNDCLASSW { lpfnWndProc: Some(procedure), hInstance: instance, lpszClassName: w!("LocalFlowNoteGlass"), ..Default::default() };
        RegisterClassW(&class);
        let hwnd = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED | WS_EX_TOPMOST,
            w!("LocalFlowNoteGlass"), w!("LocalFlow note glass"), WS_POPUP, 0, 0, 0, 0, None, None, Some(instance), None)?;
        round(hwnd);
        Ok(hwnd)
    }
    // `None` has no glass. Everything here runs on the main thread, which owns the window.
    pub fn theme(window: &tauri::WebviewWindow, light: Option<bool>) -> Result<(), String> {
        {
            let mut glass = GLASS.lock().unwrap();
            if light.is_some() && glass.window == 0 { glass.window = unsafe { create() }.map_err(|e| e.to_string())?.0 as isize; }
            glass.light = light;
            // Without transparency effects Windows fills the glass with this color.
            if let Some(light) = light { unsafe { crate::native::acrylic(HWND(glass.window as _), true, if light { 0x01FAF6F4 } else { 0x01000000 })?; } }
        }
        follow(window)
    }
    pub fn shape(window: &tauri::WebviewWindow, scale: f64, opacity: f64) -> Result<(), String> {
        { let mut glass = GLASS.lock().unwrap(); (glass.scale, glass.opacity) = (scale, opacity); }
        follow(window)
    }
    // The note scales from its top right corner, see src/styles/quick-note.css.
    pub fn follow(window: &tauri::WebviewWindow) -> Result<(), String> {
        let (handle, light, scale, opacity) = { let glass = GLASS.lock().unwrap(); (glass.window, glass.light, glass.scale, glass.opacity) };
        if handle == 0 { return Ok(()); }
        let handle = HWND(handle as _);
        let visible = light.is_some() && opacity > 0. && window.is_visible().map_err(|e| e.to_string())?;
        let (position, size) = (window.outer_position().map_err(|e| e.to_string())?, window.inner_size().map_err(|e| e.to_string())?);
        let margin = MARGIN * window.scale_factor().map_err(|e| e.to_string())?;
        let (width, height) = ((size.width as f64 - 2. * margin) * scale, (size.height as f64 - 2. * margin) * scale);
        let (right, top) = (position.x as f64 + size.width as f64 - margin, position.y as f64 + margin);
        unsafe {
            if !visible { let _ = ShowWindow(handle, SW_HIDE); return Ok(()); }
            SetLayeredWindowAttributes(handle, COLORREF(0), (opacity * 255.).round() as u8, LWA_ALPHA).map_err(|e| e.to_string())?;
            let note = window.hwnd().map_err(|e| e.to_string())?;
            SetWindowPos(handle, Some(note), (right - width).round() as i32, top.round() as i32, width.round() as i32, height.round() as i32, SWP_NOACTIVATE | SWP_SHOWWINDOW).map_err(|e| e.to_string())
        }
    }
}
