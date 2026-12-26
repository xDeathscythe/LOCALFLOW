use windows::{
    core::Interface,
    Win32::{
        System::Com::*,
        UI::{Accessibility::*, WindowsAndMessaging::*},
    },
};

// Only called for a process with simultaneous active capture and playback.
pub fn identify(pid: u32, executable: &str, browser: bool) -> Option<&'static str> {
    match executable.to_ascii_lowercase().as_str() {
        "zoom.exe" => Some("Zoom"),
        "ms-teams.exe" | "teams.exe" => Some("Microsoft Teams"),
        "webex.exe" | "webexmta.exe" | "ciscocollabhost.exe" => Some("Webex"),
        "aera.exe" | "chrome.exe" | "msedge.exe" | "brave.exe" | "firefox.exe" if browser => {
            foreground_room(pid).ok().flatten()
        }
        _ => None,
    }
}

// Inspect only the foreground browser's document URL. No page text, titles,
// editable fields or URLs leave this function.
fn foreground_room(pid: u32) -> windows::core::Result<Option<&'static str>> {
    unsafe {
        let window = GetForegroundWindow();
        let mut owner = 0;
        GetWindowThreadProcessId(window, Some(&mut owner));
        if owner != pid {
            return Ok(None);
        }
        let automation: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)?;
        let document = automation.CreatePropertyCondition(
            UIA_ControlTypePropertyId,
            &UIA_DocumentControlTypeId.0.into(),
        )?;
        let root = automation.ElementFromHandle(window)?;
        let page = root.FindFirst(TreeScope_Descendants, &document)?;
        if page.CurrentIsOffscreen()?.as_bool() {
            return Ok(None);
        }
        let pattern: IUIAutomationValuePattern =
            page.GetCurrentPattern(UIA_ValuePatternId)?.cast()?;
        Ok(room(&pattern.CurrentValue()?.to_string()))
    }
}

fn room(address: &str) -> Option<&'static str> {
    let url = tauri::Url::parse(address).ok()?;
    if url.scheme() != "https" || url.port().is_some() {
        return None;
    }
    let path = url.path().trim_matches('/');
    let parts: Vec<_> = path.split('/').collect();
    match url.host_str()? {
        "meet.google.com" => {
            let code = path.as_bytes();
            (code.len() == 12
                && code.iter().enumerate().all(|(i, c)| {
                    if i == 3 || i == 8 {
                        *c == b'-'
                    } else {
                        c.is_ascii_lowercase()
                    }
                }))
            .then_some("Google Meet")
        }
        "teams.microsoft.com" | "teams.live.com" | "teams.cloud.microsoft" => matches!(
            parts.as_slice(),
            ["v2"] | ["meet", _, ..] | ["l", "meetup-join", _, ..]
        )
        .then_some("Microsoft Teams"),
        host if host == "zoom.us" || host.ends_with(".zoom.us") => {
            let id = match parts.as_slice() {
                ["wc", "join", id] | ["wc", id, "join"] | ["wc", id, "start"] => id,
                _ => return None,
            };
            ((9..=11).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_digit()))
                .then_some("Zoom")
        }
        host if host.ends_with(".webex.com")
            && matches!(
                parts.as_slice(),
                ["meet", _] | ["join", _] | ["webappng", "sites", _, "meeting", ..]
            ) =>
        {
            Some("Webex")
        }
        "meet.jit.si" if !path.is_empty() => Some("Jitsi Meet"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn service_identity_is_independent_of_window_language() {
        assert_eq!(identify(1, "ZOOM.EXE", false), Some("Zoom"));
        assert_eq!(identify(1, "ms-teams.exe", false), Some("Microsoft Teams"));
        for app in [
            "Discord.exe",
            "DiscordPTB.exe",
            "game.exe",
            "zoom-helper.exe",
        ] {
            assert_eq!(identify(1, app, true), None);
        }
        assert_eq!(
            room("https://meet.google.com/abc-defg-hij?hl=ja"),
            Some("Google Meet")
        );
        assert_eq!(
            room("https://us02web.zoom.us/wc/123456789/join"),
            Some("Zoom")
        );
        for address in [
            "https://meet.google.com/",
            "https://meet.google.com.evil.org/abc-defg-hij",
            "https://discord.com/channels/1/2",
            "https://notzoom.us/wc/123456789/join",
            "https://discord.com/?redirect=https://meet.google.com/abc-defg-hij",
        ] {
            assert_eq!(room(address), None);
        }
    }
}
