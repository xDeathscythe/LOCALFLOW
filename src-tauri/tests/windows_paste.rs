#![cfg(windows)]

#[path = "../src/paste.rs"]
mod paste;

#[link(name = "user32")]
extern "system" {
    fn CreateWindowStationW(name: *const u16, flags: u32, access: u32, security: usize) -> usize;
    fn SetProcessWindowStation(station: usize) -> i32;
}

#[test]
fn paste_uses_the_sequence_visible_to_the_keyboard_helper() {
    // This integration test has its own process and clipboard, separate from the user's.
    unsafe {
        let station = CreateWindowStationW(std::ptr::null(), 0, 0x0004, 0); // WINSTA_ACCESSCLIPBOARD
        assert_ne!(station, 0);
        assert_ne!(SetProcessWindowStation(station), 0);
    }
    clipboard_win::set_clipboard_string("original").unwrap();
    let change = paste::prepare("Živeli 日本語").unwrap();
    assert_eq!(clipboard_win::seq_num().unwrap().get() as u64, change);
    assert_eq!(clipboard_win::get_clipboard_string().unwrap(), "Živeli 日本語");
    paste::finish(change, true).unwrap();
    assert_eq!(clipboard_win::get_clipboard_string().unwrap(), "original");

    let change = paste::prepare("next").unwrap();
    clipboard_win::set_clipboard_string("new copy").unwrap();
    paste::finish(change, true).unwrap();
    assert_eq!(clipboard_win::get_clipboard_string().unwrap(), "new copy");
}
