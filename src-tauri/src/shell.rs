// The parts of LocalFlow around its windows: the menu bar (macOS) or notification area (Windows) icon with the next
// calendar events, opening at login, and the theme that follows the system.
use serde_json::{json, Value};
use std::sync::{atomic::{AtomicBool, Ordering}, Mutex};
use tauri::{menu::{IsMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem}, tray::TrayIconBuilder, Wry};

pub const TRAY: &str = "main";
static TRAY_ON: AtomicBool = AtomicBool::new(true);
/// Up to six events: label, link and end in milliseconds.
static EVENTS: Mutex<Vec<(String, String, i64)>> = Mutex::new(Vec::new());
/// The next event for the title beside the icon (macOS) or its tooltip (Windows): name, time as the host wrote it, start, end.
static NEXT: Mutex<Option<(String, String, i64, i64)>> = Mutex::new(None);
static TITLE_ON: AtomicBool = AtomicBool::new(true);

fn file() -> Result<std::path::PathBuf, String> { Ok(crate::paths::profile()?.join("shell.json")) }
fn stored() -> Value { file().ok().and_then(|file| std::fs::read(file).ok()).and_then(|bytes| serde_json::from_slice(&bytes).ok()).filter(Value::is_object).unwrap_or(json!({})) }
fn store(value: &Value) -> Result<(), String> {
    let file = file()?;
    std::fs::create_dir_all(file.parent().ok_or("Invalid profile.")?).map_err(|e| e.to_string())?;
    let temporary = file.with_extension("json.tmp");
    std::fs::write(&temporary, value.to_string()).map_err(|e| e.to_string())?;
    std::fs::rename(temporary, file).map_err(|e| e.to_string())
}
pub fn tray_on() -> bool { TRAY_ON.load(Ordering::Relaxed) }
pub fn settings() -> Value { json!({"tray": tray_on(), "trayTitle": TITLE_ON.load(Ordering::Relaxed), "login": login::enabled(), "loginAvailable": login::available()}) }

pub fn setup(app: &tauri::AppHandle) -> Result<(), String> {
    TRAY_ON.store(stored()["tray"].as_bool().unwrap_or(true), Ordering::Relaxed);
    TITLE_ON.store(stored()["trayTitle"].as_bool().unwrap_or(true), Ordering::Relaxed);
    if tray_on() { tray(app)?; }
    // An app that was moved or updated keeps opening at login from its new place.
    if login::enabled() { if let Err(error) = login::set(true) { eprintln!("Open at login: {error}"); } }
    system::watch(app);
    // Events that have ended leave the menu.
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
            let now = now();
            let ended = EVENTS.lock().unwrap().iter().any(|event| event.2 <= now);
            if ended { EVENTS.lock().unwrap().retain(|event| event.2 > now); refresh(&handle); }
            // "in 12 min" counts down.
            show_next(&handle);
        }
    });
    Ok(())
}
fn now() -> i64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |time| time.as_millis() as i64) }

fn menu(app: &tauri::AppHandle) -> tauri::Result<Menu<Wry>> {
    let mut items: Vec<Box<dyn IsMenuItem<Wry>>> = vec![
        Box::new(MenuItem::with_id(app, "show", "Show LocalFlow", true, None::<&str>)?),
        Box::new(MenuItem::with_id(app, "command-search", "Search…", true, None::<&str>)?),
        Box::new(MenuItem::with_id(app, "notes-new", "New page", true, None::<&str>)?),
    ];
    let events = EVENTS.lock().unwrap().clone();
    if !events.is_empty() {
        items.push(Box::new(PredefinedMenuItem::separator(app)?));
        items.push(Box::new(MenuItem::with_id(app, "events", "Next events", false, None::<&str>)?));
        for (at, (label, link, _)) in events.iter().enumerate() {
            items.push(Box::new(MenuItem::with_id(app, format!("event-{at}"), label, !link.is_empty(), None::<&str>)?));
        }
    }
    items.push(Box::new(PredefinedMenuItem::separator(app)?));
    items.push(Box::new(MenuItem::with_id(app, "quit", "Quit LocalFlow", true, None::<&str>)?));
    let items: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(|item| item.as_ref()).collect();
    Menu::with_items(app, &items)
}
/// One entry of the tray menu; the window test uses it as well.
pub fn chosen(app: &tauri::AppHandle, item: &str) {
    match item {
        "show" => crate::show(app),
        "command-search" => { let _ = crate::command_search::dispatch(app, "command-search-toggle", &Value::Null); }
        "notes-new" => crate::notes_shell::open(app, "view:new"),
        "quit" => crate::quit(app.clone()),
        id => if let Some(at) = id.strip_prefix("event-").and_then(|at| at.parse::<usize>().ok()) {
            let link = EVENTS.lock().unwrap().get(at).map(|event| event.1.clone());
            if let Some(link) = link.filter(|link| link.starts_with("https://")) {
                use tauri_plugin_opener::OpenerExt;
                let _ = app.opener().open_url(link, None::<&str>);
            }
        },
    }
}
fn tray(app: &tauri::AppHandle) -> Result<(), String> {
    if app.tray_by_id(TRAY).is_some() { return Ok(()); }
    let icon = tauri::image::Image::from_bytes(include_bytes!("../../assets/localflow-logo-32.png")).map_err(|e| e.to_string())?;
    TrayIconBuilder::with_id(TRAY).icon(icon).tooltip("LocalFlow").menu(&menu(app).map_err(|e| e.to_string())?)
        .on_menu_event(|app, event: MenuEvent| chosen(app, event.id.as_ref())).build(app).map_err(|e| e.to_string())?;
    Ok(())
}
fn refresh(app: &tauri::AppHandle) {
    let Some(tray) = app.tray_by_id(TRAY) else { return };
    if let Ok(menu) = menu(app) { let _ = tray.set_menu(Some(menu)); }
    show_next(app);
}
/// "Review in 12 min", "Now · Review" or "Review · Thu 14:00" for an event in the next twelve hours.
fn headline(next: &(String, String, i64, i64), now: i64) -> Option<String> {
    let (title, at, start, end) = next;
    if *end <= now || *start - now > 12 * 3_600_000 { return None; }
    if *start <= now { return Some(format!("Now · {title}")); }
    let minutes = (*start - now + 59_999) / 60_000;
    Some(if minutes <= 60 { format!("{title} in {minutes} min") } else { format!("{title} · {at}") })
}
fn show_next(app: &tauri::AppHandle) {
    let Some(tray) = app.tray_by_id(TRAY) else { return };
    let text = if TITLE_ON.load(Ordering::Relaxed) { NEXT.lock().unwrap().as_ref().and_then(|next| headline(next, now())) } else { None };
    #[cfg(target_os = "macos")]
    { let _ = tray.set_title(text.as_deref()); }
    #[cfg(not(target_os = "macos"))]
    { let _ = tray.set_tooltip(Some(text.map_or_else(|| "LocalFlow".to_owned(), |text| format!("LocalFlow\n{text}")))); }
}
/// The first event that has not ended, with {title, at, startMs, endMs} from host/tray-events.cjs.
fn next(value: &Value) -> Option<(String, String, i64, i64)> {
    let now = now();
    value.as_array()?.iter().find_map(|event| {
        let clean = |name: &str| event[name].as_str().unwrap_or("").chars().filter(|c| !c.is_control()).collect::<String>();
        let mut title: String = clean("title").trim().chars().take(28).collect();
        if clean("title").trim().chars().count() > 28 { title.push('…'); }
        let at: String = clean("at").chars().take(24).collect();
        let (start, end) = (event["startMs"].as_i64()?, event["endMs"].as_i64()?);
        (!title.is_empty() && end > now).then_some((title, at, start, end))
    })
}

/// Reads at most six events of the form {label, url, endMs}; the host formats them (host/tray-events.cjs).
fn events(value: &Value) -> Vec<(String, String, i64)> {
    let now = now();
    value.as_array().map(|list| list.iter().filter_map(|event| {
        let label: String = event["label"].as_str()?.chars().filter(|c| !c.is_control()).take(80).collect();
        let link = event["url"].as_str().filter(|url| url.starts_with("https://") && url.len() <= 2000).unwrap_or("").to_owned();
        let end = event["endMs"].as_i64()?;
        (!label.is_empty() && end > now).then_some((label, link, end))
    }).take(6).collect()).unwrap_or_default()
}

pub fn dispatch(app: &tauri::AppHandle, method: &str, value: &Value) -> Result<Value, String> {
    match method {
        "shell-settings" => {}
        "shell-tray" => {
            let on = value.as_bool().ok_or("Choose on or off.")?;
            let mut saved = stored();
            saved["tray"] = json!(on);
            store(&saved)?;
            TRAY_ON.store(on, Ordering::Relaxed);
            if on { tray(app)?; } else { app.remove_tray_by_id(TRAY); }
        }
        "shell-tray-title" => {
            let on = value.as_bool().ok_or("Choose on or off.")?;
            let mut saved = stored();
            saved["trayTitle"] = json!(on);
            store(&saved)?;
            TITLE_ON.store(on, Ordering::Relaxed);
            show_next(app);
        }
        "shell-login" => login::set(value.as_bool().ok_or("Choose on or off.")?)?,
        "tray-events" => { *EVENTS.lock().unwrap() = events(value); *NEXT.lock().unwrap() = next(value); refresh(app); }
        _ => return Err("Unknown shell operation.".into()),
    }
    Ok(settings())
}
/// Launched by the login item: the window stays hidden where the Dock or the tray icon can bring it back.
pub fn starts_hidden() -> bool {
    static FIRST: AtomicBool = AtomicBool::new(true);
    FIRST.swap(false, Ordering::Relaxed) && std::env::args().any(|argument| argument == login::ARGUMENT) && (cfg!(target_os = "macos") || tray_on())
}

/// Opening at login. Development builds and test profiles write to the profile instead of the system,
/// so that they never start at the next login of the user.
mod login {
    pub const ARGUMENT: &str = "--autostart";
    #[cfg(target_os = "macos")]
    const LABEL: &str = "local.localflow.desktop";
    fn test_file() -> Option<std::path::PathBuf> {
        (cfg!(debug_assertions) || std::env::var_os("LOCALFLOW_USER_DATA").is_some()).then(|| crate::paths::profile().ok().map(|root| root.join("login-item.txt"))).flatten()
    }
    pub fn available() -> bool { cfg!(any(windows, target_os = "macos")) }
    fn program() -> Result<std::path::PathBuf, String> { std::env::current_exe().map_err(|e| e.to_string()) }

    #[cfg(target_os = "macos")]
    fn agent() -> Result<std::path::PathBuf, String> {
        if let Some(file) = test_file() { return Ok(file); }
        let home = std::env::var_os("HOME").ok_or("No home folder.")?;
        Ok(std::path::PathBuf::from(home).join("Library/LaunchAgents").join(format!("{LABEL}.plist")))
    }
    /// A launch agent that opens the app bundle through Launch Services, in the background.
    #[cfg(target_os = "macos")]
    pub fn agent_text(program: &std::path::Path) -> String {
        let bundle = program.ancestors().find(|path| path.extension().is_some_and(|extension| extension == "app")).unwrap_or(program);
        let escape = |text: &str| text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        format!(r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{LABEL}</string>
  <key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-g</string><string>{}</string><string>--args</string><string>{ARGUMENT}</string></array>
  <key>RunAtLoad</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
</dict>
</plist>
"#, escape(&bundle.to_string_lossy()))
    }
    #[cfg(target_os = "macos")]
    pub fn enabled() -> bool { agent().is_ok_and(|file| file.is_file()) }
    #[cfg(target_os = "macos")]
    pub fn set(on: bool) -> Result<(), String> {
        let file = agent()?;
        if !on { return if file.exists() { std::fs::remove_file(file).map_err(|e| e.to_string()) } else { Ok(()) }; }
        std::fs::create_dir_all(file.parent().ok_or("Invalid folder.")?).map_err(|e| e.to_string())?;
        let text = agent_text(&program()?);
        if std::fs::read_to_string(&file).is_ok_and(|current| current == text) { return Ok(()); }
        std::fs::write(file, text).map_err(|e| e.to_string())
    }

    #[cfg(windows)]
    mod run {
        use windows::{core::{w, HSTRING, PCWSTR}, Win32::System::Registry::*};
        const KEY: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Run");
        const NAME: PCWSTR = w!("LocalFlow");
        pub fn read() -> Option<String> {
            let mut buffer = vec![0u16; 2048];
            let mut size = (buffer.len() * 2) as u32;
            unsafe { RegGetValueW(HKEY_CURRENT_USER, KEY, NAME, RRF_RT_REG_SZ, None, Some(buffer.as_mut_ptr() as _), Some(&mut size as *mut u32)) }.ok().ok()?;
            Some(String::from_utf16_lossy(&buffer[..(size as usize / 2).saturating_sub(1)]))
        }
        pub fn write(command: &str) -> Result<(), String> {
            let data = HSTRING::from(command);
            unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, KEY, NAME, REG_SZ.0, Some(data.as_ptr() as _), (data.len() as u32 + 1) * 2) }.ok().map_err(|e| e.to_string())
        }
        pub fn remove() -> Result<(), String> {
            let result = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, KEY, NAME) };
            if result.is_ok() || result == windows::Win32::Foundation::ERROR_FILE_NOT_FOUND { Ok(()) } else { Err(result.to_hresult().message()) }
        }
    }
    #[cfg(windows)]
    pub fn command(program: &std::path::Path) -> String { format!("\"{}\" {ARGUMENT}", program.display()) }
    #[cfg(windows)]
    pub fn enabled() -> bool { match test_file() { Some(file) => file.is_file(), None => run::read().is_some() } }
    #[cfg(windows)]
    pub fn set(on: bool) -> Result<(), String> {
        let command = command(&program()?);
        match test_file() {
            Some(file) => if on { std::fs::write(file, command).map_err(|e| e.to_string()) } else if file.exists() { std::fs::remove_file(file).map_err(|e| e.to_string()) } else { Ok(()) },
            None => if !on { run::remove() } else if run::read().as_deref() == Some(command.as_str()) { Ok(()) } else { run::write(&command) },
        }
    }

    #[cfg(not(any(windows, target_os = "macos")))]
    pub fn enabled() -> bool { let _ = test_file; false }
    #[cfg(not(any(windows, target_os = "macos")))]
    pub fn set(_: bool) -> Result<(), String> { let _ = program; Err("Opening at login is not available on this system.".into()) }
}

/// The light or dark choice of the system, for the theme "Follow the system".
pub mod system {
    #[cfg(target_os = "macos")]
    pub fn light() -> bool {
        // The key exists only while the system is dark, also under the automatic setting.
        std::process::Command::new("/usr/bin/defaults").args(["read", "-g", "AppleInterfaceStyle"]).output()
            .map_or(true, |output| !String::from_utf8_lossy(&output.stdout).trim().eq_ignore_ascii_case("dark"))
    }
    #[cfg(windows)]
    pub fn light() -> bool {
        use windows::{core::w, Win32::System::Registry::*};
        let (mut value, mut size) = (1u32, 4u32);
        let result = unsafe { RegGetValueW(HKEY_CURRENT_USER, w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"), w!("AppsUseLightTheme"), RRF_RT_REG_DWORD, None, Some(&mut value as *mut u32 as _), Some(&mut size as *mut u32)) };
        result.is_err() || value != 0
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    pub fn light() -> bool { false }

    /// macOS tells every app when the appearance changes; Windows sends ThemeChanged to the windows (see main.rs).
    #[cfg(target_os = "macos")]
    pub fn watch(app: &tauri::AppHandle) {
        use objc2_foundation::{NSDistributedNotificationCenter, NSNotification, NSString};
        let app = app.clone();
        let block = block2::RcBlock::new(move |_: std::ptr::NonNull<NSNotification>| {
            let app = app.clone();
            // The setting is written just before the notice; a short wait reads the new value.
            std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_millis(250)); crate::native::follow_system(&app); });
        });
        let (center, name) = (NSDistributedNotificationCenter::defaultCenter(), NSString::from_str("AppleInterfaceThemeChangedNotification"));
        // SAFETY: the block only clones a thread-safe handle; the observer lives as long as the app.
        let observer = unsafe { center.addObserverForName_object_queue_usingBlock(Some(&*name), None, None, &block) };
        std::mem::forget(observer);
    }
    #[cfg(not(target_os = "macos"))]
    pub fn watch(_: &tauri::AppHandle) {}
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn events_are_checked() {
        let later = now() + 3_600_000;
        let list = events(&json!([
            {"label": "Thu 14:00 · Review", "url": "https://meet.example/abc", "endMs": later},
            {"label": "Old", "url": "https://x", "endMs": 1},
            {"label": "Line\nbreak", "url": "javascript:alert(1)", "endMs": later},
            {"label": "", "endMs": later},
        ]));
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].1, "https://meet.example/abc");
        assert_eq!(list[1], ("Linebreak".into(), String::new(), later));
        assert!(events(&json!({"label": "x"})).is_empty());
        assert_eq!(events(&json!(vec![json!({"label":"a","endMs":later}); 10])).len(), 6);
    }
    #[test]
    fn next_event_counts_down() {
        let now = now();
        let first = next(&json!([{"label": "x", "title": "Old", "startMs": 1, "endMs": 2}, {"title": "Weekly\nreview of all the long things here", "at": "Thu 14:00", "startMs": now + 600_000, "endMs": now + 3_600_000}])).unwrap();
        assert_eq!(first.0, "Weeklyreview of all the long…");
        assert_eq!(headline(&first, now).unwrap(), "Weeklyreview of all the long… in 10 min");
        assert_eq!(headline(&first, now + 700_000).unwrap(), "Now · Weeklyreview of all the long…");
        assert_eq!(headline(&("Plan".into(), "Thu 14:00".into(), now + 7_200_000, now + 9_000_000), now).unwrap(), "Plan · Thu 14:00");
        assert!(headline(&("Far".into(), String::new(), now + 13 * 3_600_000, now + 14 * 3_600_000), now).is_none());
        assert!(next(&json!({"title": "x"})).is_none());
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn launch_agent_opens_the_bundle() {
        let text = login::agent_text(std::path::Path::new("/Applications/Local & Flow.app/Contents/MacOS/LocalFlow"));
        assert!(text.contains("<string>/Applications/Local &amp; Flow.app</string>"), "{text}");
        assert!(text.contains("<string>--autostart</string>") && text.contains("<key>RunAtLoad</key><true/>"));
    }
    #[cfg(windows)]
    #[test]
    fn run_entry_is_quoted() { assert_eq!(login::command(std::path::Path::new(r"C:\Program Files\LocalFlow\LocalFlow.exe")), r#""C:\Program Files\LocalFlow\LocalFlow.exe" --autostart"#); }
}
