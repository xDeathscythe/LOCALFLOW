//! Sites that a note may show inside a page. macOS asks for permission for every frame, Windows only for the main one.
//! The listed providers are always allowed; any other https page only after the host checked that it may be framed
//! (host/notes/embed-check.cjs, approved in host_call of main.rs) and only for this run of the app. The content security
//! policy allows https frames in general (tauri.conf.json); on Windows `guard_frames` applies this rule to every frame,
//! as WKWebView does by itself on macOS.
use std::{collections::HashSet, sync::{LazyLock, Mutex}};

static HOSTS: LazyLock<Vec<String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/lib/embed-hosts.json")).unwrap_or_default()
});

static CHECKED: LazyLock<Mutex<HashSet<String>>> = LazyLock::new(|| Mutex::new(HashSet::new()));

/** A page the host found frameable; its site may load in a frame. */
pub fn approve(src: &str) {
    if let Ok(url) = tauri::Url::parse(src) {
        if url.scheme() == "https" {
            if let Some(host) = url.host_str() {
                if let Ok(mut checked) = CHECKED.lock() {
                    checked.insert(host.to_ascii_lowercase());
                }
            }
        }
    }
}

pub fn allowed(url: &tauri::Url) -> bool {
    match url.scheme() {
        "https" => url.host_str().is_some_and(|host| {
            HOSTS.iter().any(|allowed| allowed == host)
                || CHECKED.lock().is_ok_and(|checked| checked.contains(&host.to_ascii_lowercase()))
        }),
        // Interactive blocks; the answer carries its own rules, see assets.rs.
        "localflow-asset" => true,
        // Empty helper frames inside those sites.
        "about" => true,
        _ => false,
    }
}

/** Frames of a page: the navigation rule, plus the own files that Windows serves from http://localflow-asset.localhost. */
pub fn frame_allowed(url: &tauri::Url) -> bool {
    allowed(url) || (url.scheme() == "http" && url.host_str() == Some("localflow-asset.localhost"))
}

/** Windows asks the navigation rule only for the top page; frames are checked here. */
#[cfg_attr(not(windows), allow(unused_variables))]
pub fn guard_frames(window: &tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(windows)]
    window
        .with_webview(|platform| unsafe {
            use webview2_com::{FrameNavigationStartingEventHandler, Microsoft::Web::WebView2::Win32::*};
            use windows::core::PWSTR;
            let setup = || -> windows::core::Result<()> {
                let view = platform.controller().CoreWebView2()?;
                let handler = FrameNavigationStartingEventHandler::create(Box::new(|_, args| {
                    let Some(args) = args else { return Ok(()) };
                    let mut raw = PWSTR::null();
                    args.Uri(&mut raw)?;
                    let uri = raw.to_string().unwrap_or_default();
                    windows::Win32::System::Com::CoTaskMemFree(Some(raw.0 as _));
                    if !tauri::Url::parse(&uri).is_ok_and(|url| frame_allowed(&url)) {
                        args.SetCancel(true)?;
                    }
                    Ok(())
                }));
                let mut token = 0;
                view.add_FrameNavigationStarting(&handler, &mut token)?;
                Ok(())
            };
            if let Err(error) = setup() {
                eprintln!("Frame rule: {error}");
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_listed_sites() {
        let allow = |url: &str| allowed(&tauri::Url::parse(url).unwrap());
        assert!(allow("https://www.youtube-nocookie.com/embed/x"));
        assert!(allow("about:blank"));
        assert!(allow("localflow-asset://localhost/00000000000000000000000000000000/block.html"));
        assert!(!allow("http://www.youtube-nocookie.com/embed/x"));
        assert!(!allow("https://example.com/"));
        assert!(!allow("https://www.youtube-nocookie.com.example.com/"));
        assert!(!allow("file:///etc/passwd"));
        assert!(!allow("https://checked.example/"));
        approve("https://Checked.example/page");
        approve("http://plain.example/");
        assert!(allow("https://checked.example/other"));
        assert!(!allow("https://plain.example/"));
        assert!(!allow("https://sub.checked.example/"));
        assert!(frame_allowed(&tauri::Url::parse("http://localflow-asset.localhost/x/block.html").unwrap()));
        assert!(!allow("http://localflow-asset.localhost/x/block.html"));
    }
}
