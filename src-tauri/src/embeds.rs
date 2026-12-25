//! Sites that a note may show inside a page. macOS asks for permission for every frame, Windows only for the main one,
//! where the content security policy in tauri.conf.json applies the same list (tests/embeds.test.ts compares them).
use std::sync::LazyLock;

static HOSTS: LazyLock<Vec<String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/lib/embed-hosts.json")).unwrap_or_default()
});

pub fn allowed(url: &tauri::Url) -> bool {
    match url.scheme() {
        "https" => url
            .host_str()
            .is_some_and(|host| HOSTS.iter().any(|allowed| allowed == host)),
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
    }
}
