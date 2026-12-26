use serde_json::{json, Value};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use crate::paths::ProfileWebview;

// The sizes of public/edge-shape.js: the body with the curves to the screen edge above and below it, plus room for the
// overshoot of the springs.
type Size = (f64, f64);
const CARD: Size = (244., 235.);
const RAIL: Size = (40., 166.);
const PILL: Size = (33., 139.);
const HANDLE: Size = (5., 92.);
// On Windows only the painted region receives input, so the window stays anchored under the pointer during hover.
// Elsewhere the whole window does, so a resting notch covers no more than its handle.
const RESTING: Size = if cfg!(windows) { (RAIL.0, CARD.1) } else { HANDLE };
// The middle of the notch below the top of the work area.
const MIDDLE: f64 = 152.;
// The surface folds back within this time; the window keeps its size until then.
const FOLD: std::time::Duration = std::time::Duration::from_millis(520);
// An offer or a finished note opens by itself, and folds after this time unless the pointer is on it.
const PEEK: std::time::Duration = std::time::Duration::from_secs(20);

// Both changes happen in one turn of the event loop, so no frame shows only one of them.
fn place(window: &tauri::WebviewWindow, position: tauri::PhysicalPosition<i32>, size: tauri::PhysicalSize<u32>) -> Result<(), String> {
    let target = window.clone();
    window.run_on_main_thread(move || {
        let result = target.set_size(size).and_then(|_| target.set_position(position));
        if let Err(error) = result { eprintln!("Notch position: {error}"); }
        #[cfg(windows)]
        if let Err(error) = crate::edge_region::refresh(&target) { eprintln!("Notch shape: {error}"); }
    }).map_err(|e| e.to_string())
}

// Non-focusable overlays have no browser commands or room for modal dialogs.
const OVERLAY_INPUT: &str = r#"
    window.addEventListener('contextmenu', event => event.preventDefault());
    window.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey) event.preventDefault();
    });
"#;

fn set_overlay_visible(window: &tauri::WebviewWindow, visible: bool) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
            SWP_SHOWWINDOW,
        };
        let mut flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
            | if visible { SWP_SHOWWINDOW } else { SWP_HIDEWINDOW };
        if visible && !window.is_visible().map_err(|e| e.to_string())? {
            // Hidden Tao windows retain initial caption insets until their borderless frame is recalculated.
            flags |= SWP_FRAMECHANGED;
        }
        // ponytail: one native call restores z-order and visibility without activating the overlay.
        SetWindowPos(
            window.hwnd().map_err(|e| e.to_string())?,
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            flags,
        )
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    if visible {
        window.show()
    } else {
        window.hide()
    }
    .map_err(|e| e.to_string())?;
    Ok(())
}
// WebKit follows the pointer only in the key window, which the notch never is, so its page gets the position from here.
#[cfg(target_os = "macos")]
mod pointer {
    use objc2::{define_class, msg_send, rc::Retained, sel, AllocAnyThread, DefinedClass, Message};
    use objc2_app_kit::{NSEvent, NSTrackingArea, NSTrackingAreaOptions, NSView};
    use objc2_foundation::{NSObject, NSObjectProtocol};
    use tauri::Emitter;
    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "LocalFlowNotchPointer"]
        #[ivars = (tauri::AppHandle, Retained<NSView>)]
        struct Pointer;
        impl Pointer {
            #[unsafe(method(mouseEntered:))]
            fn entered(&self, event: &NSEvent) { self.send(Some(event)); }
            #[unsafe(method(mouseMoved:))]
            fn moved(&self, event: &NSEvent) { self.send(Some(event)); }
            #[unsafe(method(mouseExited:))]
            fn exited(&self, _: &NSEvent) {
                // Resizing the window can report an exit although the pointer has not left.
                let inside = self.ivars().1.window().is_some_and(|window| {
                    let (point, frame) = (NSEvent::mouseLocation(), window.frame());
                    point.x >= frame.origin.x && point.x <= frame.origin.x + frame.size.width && point.y >= frame.origin.y && point.y <= frame.origin.y + frame.size.height
                });
                if !inside { self.send(None); }
            }
        }
    );
    impl Pointer {
        fn send(&self, event: Option<&NSEvent>) {
            let (app, view) = self.ivars();
            let point = event.map(|event| {
                let point = view.convertPoint_fromView(event.locationInWindow(), None);
                [point.x, if view.isFlipped() { point.y } else { view.bounds().size.height - point.y }]
            });
            let _ = app.emit_to("edge", "edge-pointer", point);
        }
    }
    pub fn follow(app: tauri::AppHandle, webview: *mut std::ffi::c_void) {
        // Tauri passes its live web view and runs this on the main thread.
        let view = unsafe { &*(webview as *const NSView) };
        // The page keeps its full size at the middle of the right edge and the window only uncovers it. A page that is resized with
        // its window shows one frame at the old place.
        if let Some(parent) = unsafe { view.superview() } {
            view.setTranslatesAutoresizingMaskIntoConstraints(false);
            for constraint in [
                view.widthAnchor().constraintEqualToConstant(super::CARD.0),
                view.heightAnchor().constraintEqualToConstant(super::CARD.1),
                view.trailingAnchor().constraintEqualToAnchor(&parent.trailingAnchor()),
                view.centerYAnchor().constraintEqualToAnchor(&parent.centerYAnchor()),
            ] { constraint.setActive(true); }
            // WebKit takes the part above the window for a title bar and would push the page below it.
            let adjusts = sel!(_setAutomaticallyAdjustsContentInsets:);
            if view.respondsToSelector(adjusts) { let _: () = unsafe { msg_send![view, _setAutomaticallyAdjustsContentInsets: false] }; }
        }
        let owner = Pointer::alloc().set_ivars((app, view.retain()));
        let owner: Retained<Pointer> = unsafe { msg_send![super(owner), init] };
        let options = NSTrackingAreaOptions::MouseEnteredAndExited | NSTrackingAreaOptions::MouseMoved
            | NSTrackingAreaOptions::ActiveAlways | NSTrackingAreaOptions::InVisibleRect;
        let area = unsafe { NSTrackingArea::initWithRect_options_owner_userInfo(NSTrackingArea::alloc(), view.bounds(), options, Some(&owner), None) };
        view.addTrackingArea(&area);
        // The area does not keep its owner alive. The notch stays until LocalFlow quits.
        std::mem::forget(owner);
    }
}
fn settings() -> Result<Value, String> {
    Ok(
        std::fs::read(crate::paths::profile()?.join("edge-panel.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or(json!({"enabled":true,"autoHide":true})),
    )
}
pub fn create(app: &tauri::AppHandle) -> Result<(), String> {
    if app.get_webview_window("edge").is_some() {
        return Ok(());
    }
    let builder = WebviewWindowBuilder::new(app, "edge", WebviewUrl::App("edge.html".into()))
        .profile_webview()?
        .initialization_script(OVERLAY_INPUT)
        .title("LocalFlow Edge")
        .inner_size(RESTING.0, RESTING.1)
        .visible(false)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .focused(false)
        .focusable(false);
    // macOS: the panel stays on screen when the user switches Spaces.
    #[cfg(target_os = "macos")]
    let builder = builder.visible_on_all_workspaces(true).accept_first_mouse(true);
    let _window = builder.build().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    {
        // Its buttons work without activating LocalFlow, so dictation still goes to the app in use.
        crate::panel::on_main(&_window, |window| crate::panel::convert(window, false))?;
        let handle = app.clone();
        _window.with_webview(move |webview| pointer::follow(handle, webview.inner())).map_err(|e| e.to_string())?;
    }
    let preferences = settings()?;
    update(
        app,
        json!({"enabled":preferences["enabled"],"autoHide":preferences["autoHide"],"theme":crate::native::theme()?,"selected":"microphone","recording":false,"starting":false,"elapsedSeconds":0,"hover":false}),
    )?;
    Ok(())
}
pub fn update(app: &tauri::AppHandle, value: Value) -> Result<(), String> {
    update_window(app, value, None)
}
// `folded` is the number of the movement that ended; a newer one keeps the window as it is.
fn update_window(app: &tauri::AppHandle, value: Value, folded: Option<u64>) -> Result<(), String> {
    let desktop = app.state::<crate::Desktop>();
    let mut state = desktop.edge.lock().unwrap();
    if folded.is_some_and(|movement| state["movement"] != movement) { return Ok(()); }
    let mut changed = false;
    for (key, value) in value.as_object().ok_or("Invalid edge state")? {
        changed |= state[key] != *value;
        state[key] = value.clone();
    }
    let meeting_active = state["meeting"]["active"].is_object();
    let focus = state["meeting"]["focus"]["kind"].as_str().unwrap_or("").to_owned();
    let subject = json!([state["meeting"]["focus"]["id"], focus, state["meeting"]["focus"]["callEnded"]]);
    if state["subject"] != subject {
        state["subject"] = subject.clone();
        let peek = matches!(focus.as_str(), "offer" | "ready" | "error") || state["meeting"]["focus"]["callEnded"] == true;
        state["peek"] = json!(peek);
        if peek {
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(PEEK).await;
                let current = handle.state::<crate::Desktop>().edge.lock().unwrap()["subject"] == subject;
                if current { let _ = update(&handle, json!({"peek":false})); }
            });
        }
    }
    let meeting_expanded = !focus.is_empty() && (state["peek"] == true || state["hover"] == true);
    // While it is folded, the meeting keeps the width of the pill, except for the progress on the resting handle.
    let meeting_pill = matches!(focus.as_str(), "recording" | "paused" | "saving");
    changed |= state["meetingExpanded"] != json!(meeting_expanded);
    state["meetingExpanded"] = json!(meeting_expanded);
    let expanded = json!(
        state["autoHide"] == false
            || state["hover"] == true
            || state["recording"] == true
            || state["starting"] == true
            || state["agentListening"] == true
            || state["busy"] == true
    );
    changed |= state["expanded"] != expanded;
    state["expanded"] = expanded;
    if let Some(window) = app.get_webview_window("edge") {
        let mut target = if meeting_expanded || (cfg!(windows) && !focus.is_empty()) { CARD }
            else if meeting_pill { PILL } else if focus == "offer" || state["expanded"] == true { RAIL } else { RESTING };
        if cfg!(windows) { target = (target.0.max(RESTING.0), CARD.1); }
        let current = match (state["width"].as_f64(), state["height"].as_f64()) { (Some(width), Some(height)) => (width, height), _ => target };
        if state["target"] != json!(target) {
            state["target"] = json!(target);
            let movement = state["movement"].as_u64().unwrap_or(0) + 1;
            state["movement"] = json!(movement);
            if target.0 < current.0 || target.1 < current.1 {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(FOLD).await;
                    let _ = update_window(&handle, json!({}), Some(movement));
                });
            }
        }
        let (width, height) = if folded.is_some() { target } else { (target.0.max(current.0), target.1.max(current.1)) };
        state["width"] = json!(width);
        state["height"] = json!(height);
        if let Some(monitor) = app
            .get_webview_window("main")
            .and_then(|main| main.current_monitor().ok().flatten())
        {
            let area = monitor.work_area();
            let scale = monitor.scale_factor();
            let size = tauri::PhysicalSize::new(
                (width * scale).round() as u32,
                (height * scale).round() as u32,
            );
            let position = tauri::PhysicalPosition::new(
                area.position.x + area.size.width as i32 - size.width as i32,
                area.position.y + (MIDDLE * scale).round() as i32 - size.height as i32 / 2,
            );
            if window.inner_size().map_err(|e| e.to_string())? != size
                || window.outer_position().map_err(|e| e.to_string())? != position {
                place(&window, position, size)?;
            }
        }
        let visible = state["enabled"] != false;
        if visible {
            set_overlay_visible(&window, true)?;
        } else if window.is_visible().map_err(|e| e.to_string())? {
            set_overlay_visible(&window, false)?;
        }
        if changed {
            window
                .emit("edge-state", &*state)
                .map_err(|e| e.to_string())?;
        }
    }
    let main_hidden = app.get_webview_window("main").is_none_or(|window| {
        !window.is_visible().unwrap_or(false) || window.is_minimized().unwrap_or(false)
    });
    let recording = state["enabled"] == false
        && main_hidden
        && (state["recording"] == true || state["starting"] == true || meeting_active);
    let created = recording && app.get_webview_window("recording").is_none();
    if created {
        let builder = WebviewWindowBuilder::new(app, "recording", WebviewUrl::App("recording.html".into()))
            .profile_webview()?
            .initialization_script(OVERLAY_INPUT)
            .title("LocalFlow dictation")
            .inner_size(144., 42.)
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focusable(false)
            .focused(false)
            .visible(false);
        #[cfg(target_os = "macos")]
        let builder = builder.visible_on_all_workspaces(true);
        builder.build().map_err(|e| e.to_string())?;
    }
    if let Some(window) = app.get_webview_window("recording") {
        if recording {
            if let Some(monitor) = app
                .get_webview_window("main")
                .and_then(|main| main.current_monitor().ok().flatten())
            {
                let area = monitor.work_area();
                let scale = monitor.scale_factor();
                let size = tauri::PhysicalSize::new(
                    (144. * scale).round() as u32,
                    (42. * scale).round() as u32,
                );
                if window.inner_size().map_err(|e| e.to_string())? != size {
                    window.set_size(size).map_err(|e| e.to_string())?;
                }
                let position = tauri::PhysicalPosition::new(
                    area.position.x + (area.size.width as i32 - (144. * scale) as i32) / 2,
                    area.position.y + area.size.height as i32 - (60. * scale) as i32,
                );
                if window.outer_position().map_err(|e| e.to_string())? != position {
                    window.set_position(position).map_err(|e| e.to_string())?;
                }
            }
            set_overlay_visible(&window, true)?;
            if changed || created {
                window
                    .emit("recording-state", &*state)
                    .map_err(|e| e.to_string())?;
            }
        } else {
            window.close().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
pub fn ready(app: &tauri::AppHandle, label: &str) -> Result<(), String> {
    let state = app.state::<crate::Desktop>().edge.lock().unwrap().clone();
    app.emit_to(label, &format!("{label}-state"), state)
        .map_err(|error| error.to_string())
}
pub fn dispatch(app: &tauri::AppHandle, method: &str, value: &Value) -> Result<Value, String> {
    match method {
        "get-edge-settings" => return settings(),
        "set-edge-settings" => {
            if !value["enabled"].is_boolean() || !value["autoHide"].is_boolean() {
                return Err("Invalid edge settings".into());
            }
            let file = crate::paths::profile()?.join("edge-panel.json");
            let temp = file.with_extension("json.tmp");
            std::fs::write(&temp, value.to_string()).map_err(|e| e.to_string())?;
            std::fs::rename(temp, file).map_err(|e| e.to_string())?;
            update(
                app,
                json!({"enabled":value["enabled"],"autoHide":value["autoHide"],"hover":false}),
            )?;
            return Ok(value.clone());
        }
        "edge-ready" => ready(app, "edge")?,
        "edge-region" => {
            if let Some(window) = app.get_webview_window("edge") { crate::edge_region::apply(&window, value)?; }
        }
        "meeting-state" => update(app, json!({"meeting":value}))?,
        "edge-hover" => update(app, json!({"hover":value.is_number()}))?,
        "edge-action" => {
            let action = value.as_str().ok_or("Invalid action")?;
            if !["agent", "microphone", "transcribe"].contains(&action) {
                return Err("Invalid action".into());
            }
            update(app, json!({"selected":action}))?;
            if action != "microphone" {
                crate::show(app);
            }
            app.emit_to("main", "edge-action", action)
                .map_err(|e| e.to_string())?;
        }
        "overlay-state" => {
            let state = value.as_object().ok_or("Invalid recording state")?;
            let allowed = [
                "recording",
                "starting",
                "agentListening",
                "recordingTarget",
                "elapsedSeconds",
                "selected",
            ];
            let state: serde_json::Map<String, Value> = state
                .iter()
                .filter(|(key, _)| allowed.contains(&key.as_str()))
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect();
            update(app, Value::Object(state))?;
        }
        "agent-state" => {
            if value["type"] == "busy" {
                update(app, json!({"busy":value["busy"]}))?;
            }
            if value["type"] == "voice" {
                update(app, json!({"voice":value["active"]}))?;
            }
            if value["type"] == "approval" {
                crate::show(app);
            }
            // A background task ended or waits for the user: signal it without taking the focus from other apps.
            if value["type"] == "attention" {
                if let Some(window) = app.get_webview_window("main") {
                    let kind = if value["critical"] == true { tauri::UserAttentionType::Critical } else { tauri::UserAttentionType::Informational };
                    let _ = window.request_user_attention(Some(kind));
                }
            }
        }
        _ => return Err("Unknown edge action".into()),
    }
    Ok(Value::Null)
}
