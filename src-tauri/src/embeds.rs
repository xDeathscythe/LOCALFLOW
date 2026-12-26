//! Sites that a note may show inside a page. macOS asks for permission for every frame, Windows only for the main one.
//! The listed providers are always allowed; any other https page only after the host checked that it may be framed
//! (host/notes/embed-check.cjs, approved in host_call of main.rs) and only for this run of the app. On Windows the
//! content security policy (frame-src https: in tauri.conf.json) is the rule for frames.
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
    }
}
