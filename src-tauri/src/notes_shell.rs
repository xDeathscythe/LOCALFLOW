// What Notes needs from the system: windows for single pages, notices with a way back to their page, the unread count
// on the app icon, and links (localflow-note://…) that open a page from outside.
use serde_json::{json, Value};
use std::sync::{atomic::{AtomicU64, Ordering}, Mutex};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use crate::paths::ProfileWebview;

const PREFIX: &str = "notes-";
static SEQUENCE: AtomicU64 = AtomicU64::new(1);
static READY: Mutex<(bool, Vec<String>)> = Mutex::new((false, Vec::new()));

pub fn is_window(label: &str) -> bool { label.strip_prefix(PREFIX).is_some_and(|rest| rest.bytes().all(|byte| byte.is_ascii_digit())) }
pub fn allows_host(method: &str) -> bool { method.starts_with("notes-") || method == "meeting-call" }
pub fn allows_native(method: &str) -> bool { matches!(method, "copy-text" | "open-url" | "open-path" | "get-appearance" | "set-appearance" | "spell-check" | "spell-learn" | "location-current") }
/// "page", "page?view=x", "page#block-x" or one of the places of Notes. Everything else is refused: a link may come from any program.
fn reference(value: &str) -> Option<String> {
    let word = |text: &str| !text.is_empty() && text.len() <= 100 && text.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_');
    let value = value.strip_prefix("localflow-note://").unwrap_or(value).trim_end_matches('/');
    if matches!(value, "view:search" | "view:new" | "view:inbox" | "view:files") { return Some(value.into()); }
    let (rest, block) = value.split_once('#').map_or((value, None), |(rest, block)| (rest, Some(block)));
    let (id, view) = rest.split_once('?').map_or((rest, None), |(id, query)| (id, Some(query)));
    let view_ok = match view { None => true, Some(query) => query.strip_prefix("view=").is_some_and(word) };
    (word(id) && view_ok && block.is_none_or(word)).then(|| value.to_owned())
}
/// Shows the main window with this page, or remembers it until the interface has loaded.
pub fn open(app: &tauri::AppHandle, value: &str) {
    let Some(reference) = reference(value) else { return };
    {
        let mut state = READY.lock().unwrap();
        if !state.0 { state.1 = vec![reference]; return; }
    }
    crate::show(app);
    let _ = app.emit_to("main", "open-note", reference);
}
const MARKDOWN: [&str; 6] = ["md", "markdown", "mdown", "mkdn", "mkd", "rmd"];
static FILES: Mutex<Vec<Value>> = Mutex::new(Vec::new());
/// Markdown files the user opened with LocalFlow, up to ten. They are shown for reading; nothing is saved by itself.
fn open_files(app: &tauri::AppHandle, values: &[String]) -> bool {
    let files: Vec<Value> = values.iter().filter_map(|value| {
        let path = value.strip_prefix("file://").map_or_else(|| std::path::PathBuf::from(value), |_| tauri::Url::parse(value).ok().and_then(|url| url.to_file_path().ok()).unwrap_or_default());
        let known = path.extension().and_then(|extension| extension.to_str()).is_some_and(|extension| MARKDOWN.contains(&extension.to_ascii_lowercase().as_str()));
        if !known || !std::fs::metadata(&path).is_ok_and(|info| info.is_file() && info.len() <= 5_000_000) { return None; }
        let text = String::from_utf8_lossy(&std::fs::read(&path).ok()?).trim_start_matches('\u{feff}').to_owned();
        Some(json!({"name": path.file_stem()?.to_string_lossy(), "path": path, "text": text}))
    }).take(10).collect();
    if files.is_empty() { return false; }
    *FILES.lock().unwrap() = files;
    open(app, "view:files");
    true
}
/// True when the arguments held a page link or a Markdown file.
pub fn open_links(app: &tauri::AppHandle, values: impl IntoIterator<Item = String>) -> bool {
    let values: Vec<String> = values.into_iter().collect();
    let Some(link) = values.iter().find(|value| value.starts_with("localflow-note://")) else { return open_files(app, &values) };
    open(app, link);
    true
}
/// The interface listens now.
pub fn ready(app: &tauri::AppHandle) {
    let waiting = { let mut state = READY.lock().unwrap(); state.0 = true; std::mem::take(&mut state.1) };
    for reference in waiting { let _ = app.emit_to("main", "open-note", reference); }
}

fn window(app: &tauri::AppHandle, value: &Value) -> Result<(), String> {
    let id = value["id"].as_str().and_then(reference).filter(|id| !id.starts_with("view:")).ok_or("Invalid page.")?;
    let theme = crate::native::theme()?;
    let script = format!("window.__LOCALFLOW_THEME={};window.__LOCALFLOW_PAGE={};", json!(theme), json!(id));
    let label = format!("{PREFIX}{}", SEQUENCE.fetch_add(1, Ordering::Relaxed));
    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("notes.html".into()))
        .profile_webview()?
        .title(format!("{} – LocalFlow", value["title"].as_str().unwrap_or("Page"))).inner_size(940., 780.).min_inner_size(380., 420.)
        .visible(false).transparent(true).disable_drag_drop_handler()
        .initialization_script(script)
        // Frames of the allowed sites, as in the main window: macOS asks for every frame.
        .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri" || crate::embeds::allowed(url) || (cfg!(debug_assertions) && matches!(url.host_str(), Some("localhost") | Some("127.0.0.1"))))
        .background_color(tauri::window::Color(0, 0, 0, 0));
    // The traffic lights sit in the page header like in the main window; Windows keeps its normal title bar.
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(tauri::LogicalPosition::new(15., 18.));
    let window = builder.build().map_err(|e| e.to_string())?;
    crate::native::appearance(&window, &theme)?;
    crate::embeds::guard_frames(&window)?;
    crate::native::location_permission(&window)?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}
fn windows(app: &tauri::AppHandle) -> Vec<tauri::WebviewWindow> { app.webview_windows().into_values().filter(|window| is_window(window.label())).collect() }
pub fn emit(app: &tauri::AppHandle, name: &str, value: &Value) {
    if !matches!(name, "niwa-event" | "notes-event" | "notes-inbox" | "notes-effects" | "meeting-event") { return; }
    for window in windows(app) { let _ = window.emit_to(window.label(), name, value); }
}
pub fn theme(app: &tauri::AppHandle, theme: &str) {
    for window in windows(app) { let _ = crate::native::appearance(&window, theme); let _ = window.emit_to(window.label(), "appearance", theme); }
}
pub async fn flush(app: &tauri::AppHandle) -> Result<(), String> {
    for window in windows(app) { crate::frontend(app, window.label(), "flush", json!([])).await?; }
    Ok(())
}
/// The window closes after its page is saved. If that fails it stays open and shows the reason.
pub fn close(window: &tauri::Window) {
    let (app, label) = (window.app_handle().clone(), window.label().to_owned());
    tauri::async_runtime::spawn(async move {
        match crate::frontend(&app, &label, "flush", json!([])).await {
            Ok(_) => { if let Some(window) = app.get_webview_window(&label) { let _ = window.destroy(); } }
            Err(error) => { let _ = app.emit_to(&label, "host-error", format!("Could not save before closing: {error}")); }
        }
    });
}

fn badge(app: &tauri::AppHandle, count: i64) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("Window unavailable")?;
    #[cfg(target_os = "macos")]
    window.set_badge_count((count > 0).then_some(count)).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
        // A red dot over the taskbar icon; Windows has no number there.
        const SIDE: i32 = 16;
        let dot: Vec<u8> = (0..SIDE * SIDE).flat_map(|at| {
            let (x, y) = ((at % SIDE) * 2 + 1 - SIDE, (at / SIDE) * 2 + 1 - SIDE);
            if x * x + y * y <= SIDE * SIDE { [214, 66, 58, 255] } else { [0, 0, 0, 0] }
        }).collect();
        window.set_overlay_icon((count > 0).then(|| tauri::image::Image::new_owned(dot, SIDE as u32, SIDE as u32))).map_err(|e| e.to_string())?;
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    let _ = (window, count);
    Ok(())
}

pub fn dispatch(app: &tauri::AppHandle, method: &str, value: &Value) -> Result<Value, String> {
    match method {
        "notes-files" => return Ok(json!(std::mem::take(&mut *FILES.lock().unwrap()))),
        "notes-window" => window(app, value)?,
        "notes-badge" => badge(app, value.as_i64().unwrap_or(0))?,
        "notes-notify" => {
            let text = |name: &str| value[name].as_str().unwrap_or("").chars().take(300).collect::<String>();
            notice::show(app, &text("title"), &text("body"), &reference(&text("pageId")).unwrap_or("view:inbox".into()))?;
        }
        _ => return Err("Unknown notes operation.".into()),
    }
    Ok(Value::Null)
}
/// Once at startup, for the installed app only: tests and development builds must not take over the links of the user.
pub fn register() {
    if cfg!(debug_assertions) || std::env::var_os("LOCALFLOW_USER_DATA").is_some() { return; }
    #[cfg(windows)]
    if let Err(error) = notice::register_links() { eprintln!("Page links: {error}"); }
}

#[cfg(target_os = "macos")]
mod notice {
    use block2::{DynBlock, RcBlock};
    use objc2::{define_class, msg_send, rc::Retained, runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject}, AnyThread};
    use objc2_foundation::{NSBundle, NSError, NSString};
    use objc2_user_notifications::*;
    use std::sync::{atomic::{AtomicU64, Ordering}, OnceLock};

    static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
    static SEQUENCE: AtomicU64 = AtomicU64::new(1);
    thread_local! { static DELEGATE: std::cell::OnceCell<Retained<Delegate>> = const { std::cell::OnceCell::new() }; }

    define_class!(
        // SAFETY: NSObject has no rules for subclasses, and the class keeps no state.
        #[unsafe(super(NSObject))]
        #[name = "LocalFlowNotices"]
        struct Delegate;
        unsafe impl NSObjectProtocol for Delegate {}
        unsafe impl UNUserNotificationCenterDelegate for Delegate {
            #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
            fn present(&self, _: &UNUserNotificationCenter, _: &UNNotification, done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>) {
                done.call((UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::List | UNNotificationPresentationOptions::Sound,));
            }
            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn respond(&self, _: &UNUserNotificationCenter, response: &UNNotificationResponse, done: &DynBlock<dyn Fn()>) {
                let identifier = response.notification().request().identifier().to_string();
                if let (Some(app), Some((_, page))) = (APP.get(), identifier.split_once('|')) { super::open(app, page); }
                done.call(());
            }
        }
    );
    pub fn show(app: &tauri::AppHandle, title: &str, body: &str, page: &str) -> Result<(), String> {
        // Notices belong to an app bundle; a bare development binary has none and macOS would end it.
        let bundle = NSBundle::mainBundle();
        if bundle.bundleIdentifier().is_none() || !bundle.bundlePath().to_string().ends_with(".app") { return Err("Notices need the installed app.".into()); }
        let _ = APP.set(app.clone());
        let (title, body, page) = (title.to_owned(), body.to_owned(), page.to_owned());
        app.run_on_main_thread(move || {
            let center = UNUserNotificationCenter::currentNotificationCenter();
            DELEGATE.with(|cell| {
                let delegate = cell.get_or_init(|| { let object = Delegate::alloc().set_ivars(()); unsafe { msg_send![super(object), init] } });
                center.setDelegate(Some(ProtocolObject::from_ref(&**delegate)));
            });
            let identifier = format!("{}|{page}", SEQUENCE.fetch_add(1, Ordering::Relaxed));
            // macOS asks the user at the first notice and answers at once afterwards.
            let send = RcBlock::new(move |granted: Bool, _: *mut NSError| {
                if !granted.as_bool() { return; }
                let content = UNMutableNotificationContent::new();
                content.setTitle(&NSString::from_str(&title));
                content.setBody(&NSString::from_str(&body));
                content.setSound(Some(&UNNotificationSound::defaultSound()));
                let request = UNNotificationRequest::requestWithIdentifier_content_trigger(&NSString::from_str(&identifier), &content, None);
                UNUserNotificationCenter::currentNotificationCenter().addNotificationRequest_withCompletionHandler(&request, None);
            });
            center.requestAuthorizationWithOptions_completionHandler(UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound | UNAuthorizationOptions::Badge, &send);
        }).map_err(|e| e.to_string())
    }
}
#[cfg(windows)]
mod notice {
    use std::sync::Mutex;
    use tauri::Manager;
    use windows::{
        core::{HSTRING, PCWSTR},
        Data::Xml::Dom::XmlDocument,
        Foundation::TypedEventHandler,
        Win32::System::Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ},
        UI::Notifications::{ToastNotification, ToastNotificationManager},
    };
    const APP: &str = "local.localflow.desktop";
    // A notice answers clicks only while its object lives.
    static SHOWN: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());

    fn set(key: &str, name: &str, value: &str) -> windows::core::Result<()> {
        let data = HSTRING::from(value);
        let bytes = (data.len() as u32 + 1) * 2;
        let (key, name) = (HSTRING::from(key), HSTRING::from(name));
        unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, &key, if name.is_empty() { PCWSTR::null() } else { PCWSTR(name.as_ptr()) }, REG_SZ.0, Some(data.as_ptr() as _), bytes) }.ok()
    }
    pub fn register_links() -> Result<(), String> {
        let program = std::env::current_exe().map_err(|e| e.to_string())?;
        let write = || -> windows::core::Result<()> {
            set(r"Software\Classes\localflow-note", "", "URL:LocalFlow page")?;
            set(r"Software\Classes\localflow-note", "URL Protocol", "")?;
            let command = format!("\"{}\" \"%1\"", program.display());
            set(r"Software\Classes\localflow-note\shell\open\command", "", &command)?;
            // LocalFlow is offered under "Open with"; the default program stays the choice of the user.
            set(r"Software\Classes\LocalFlow.Markdown", "", "Markdown document")?;
            set(r"Software\Classes\LocalFlow.Markdown\shell\open\command", "", &command)?;
            for extension in super::MARKDOWN { set(&format!(r"Software\Classes\.{extension}\OpenWithProgids"), "LocalFlow.Markdown", "")?; }
            Ok(())
        };
        write().map_err(|e| e.to_string())
    }
    fn escape(text: &str) -> String { text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;") }
    pub fn show(app: &tauri::AppHandle, title: &str, body: &str, page: &str) -> Result<(), String> {
        // Windows shows notices only for a known app ID. This one is enough without a Start menu entry.
        let key = format!(r"Software\Classes\AppUserModelId\{APP}");
        let icon = app.path().resource_dir().ok().map(|root| root.join("assets").join("localflow-logo-512.png")).filter(|path| path.is_file());
        let (app, page) = (app.clone(), page.to_owned());
        let perform = move || -> windows::core::Result<()> {
            set(&key, "DisplayName", "LocalFlow")?;
            if let Some(icon) = icon { set(&key, "IconUri", &icon.to_string_lossy())?; }
            let document = XmlDocument::new()?;
            document.LoadXml(&HSTRING::from(format!(r#"<toast><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual></toast>"#, escape(title), escape(body))))?;
            let toast = ToastNotification::CreateToastNotification(&document)?;
            toast.Activated(&TypedEventHandler::new(move |_, _| { super::open(&app, &page); Ok(()) }))?;
            ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP))?.Show(&toast)?;
            let mut shown = SHOWN.lock().unwrap();
            shown.push(toast);
            if shown.len() > 20 { shown.remove(0); }
            Ok(())
        };
        perform().map_err(|e| e.to_string())
    }
}
#[cfg(not(any(windows, target_os = "macos")))]
mod notice { pub fn show(_: &tauri::AppHandle, _: &str, _: &str, _: &str) -> Result<(), String> { Err("Notices are not available on this system.".into()) } }

#[cfg(test)]
mod tests {
    use super::reference;
    #[test]
    fn links_are_strict() {
        for good in ["abc-1_2", "localflow-note://abc", "localflow-note://abc/", "a?view=all", "a?view=v1#block-x", "view:search"] { assert!(reference(good).is_some(), "{good}"); }
        for bad in ["", "localflow-note://", "a b", "../x", "a?x=1", "a?view=", "a#", "view:trash", "a\"b", "localflow-note://a/b", &"a".repeat(101)] { assert!(reference(bad).is_none(), "{bad}"); }
    }
}
