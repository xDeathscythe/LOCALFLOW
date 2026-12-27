// Clipboard contents stay in the shell. Only the change number crosses the host bridge.
use std::sync::Mutex;

static SAVED: Mutex<Option<(u64, system::Snapshot)>> = Mutex::new(None);

pub fn prepare(text: &str) -> Result<u64, String> {
    let mut saved = SAVED.lock().unwrap();
    let (change, snapshot) = system::replace(text)?;
    *saved = Some((change, snapshot));
    Ok(change)
}

pub fn finish(change: u64, restore: bool) -> Result<(), String> {
    let mut saved = SAVED.lock().unwrap();
    if saved.as_ref().is_some_and(|(id, _)| *id == change) {
        let (_, snapshot) = saved.take().unwrap();
        if restore {
            system::restore(change, snapshot)?;
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
mod system {
    use objc2::runtime::ProtocolObject;
    use objc2_app_kit::{NSPasteboard, NSPasteboardItem, NSPasteboardTypeString, NSPasteboardWriting};
    use objc2_foundation::{NSArray, NSData, NSString};

    pub type Snapshot = Vec<Vec<(String, Vec<u8>)>>;

    pub fn replace(text: &str) -> Result<(u64, Snapshot), String> {
        replace_on(&NSPasteboard::generalPasteboard(), text)
    }

    fn replace_on(board: &NSPasteboard, text: &str) -> Result<(u64, Snapshot), String> {
        let before = board.changeCount();
        let mut snapshot = Vec::new();
        if let Some(items) = board.pasteboardItems() {
            for item in items.iter() {
                let mut formats = Vec::new();
                for kind in item.types().iter() {
                    if let Some(data) = item.dataForType(&kind) {
                        formats.push((kind.to_string(), data.to_vec()));
                    }
                }
                if !formats.is_empty() {
                    snapshot.push(formats);
                }
            }
        }
        if board.changeCount() != before {
            return Err("The clipboard changed during dictation.".into());
        }
        let change = board.clearContents() as u64;
        if !board.setString_forType(&NSString::from_str(text), unsafe { NSPasteboardTypeString }) {
            let _ = restore_on(board, change, snapshot);
            return Err("Could not copy the transcript.".into());
        }
        Ok((change, snapshot))
    }

    pub fn restore(change: u64, snapshot: Snapshot) -> Result<(), String> {
        restore_on(&NSPasteboard::generalPasteboard(), change, snapshot)
    }

    fn restore_on(board: &NSPasteboard, change: u64, snapshot: Snapshot) -> Result<(), String> {
        let mut items = Vec::new();
        for formats in snapshot {
            let item = NSPasteboardItem::new();
            for (kind, bytes) in formats {
                item.setData_forType(&NSData::with_bytes(&bytes), &NSString::from_str(&kind));
            }
            items.push(ProtocolObject::<dyn NSPasteboardWriting>::from_retained(item));
        }
        if board.changeCount() as u64 == change {
            board.clearContents();
            if !items.is_empty() && !board.writeObjects(&NSArray::from_retained_slice(&items)) {
                return Err("Could not restore the clipboard.".into());
            }
        }
        Ok(())
    }

    #[test]
    fn private_pasteboard_round_trip() {
        let board = NSPasteboard::pasteboardWithUniqueName();
        let kind = unsafe { NSPasteboardTypeString };
        board.clearContents();
        assert!(board.setString_forType(&NSString::from_str("original"), kind));
        let (change, saved) = replace_on(&board, "日本語").unwrap();
        assert_eq!(board.changeCount() as u64, change);
        assert_eq!(board.stringForType(kind).unwrap().to_string(), "日本語");
        restore_on(&board, change, saved).unwrap();
        assert_eq!(board.stringForType(kind).unwrap().to_string(), "original");
        let (change, saved) = replace_on(&board, "transcript").unwrap();
        board.clearContents();
        assert!(board.setString_forType(&NSString::from_str("newer"), kind));
        restore_on(&board, change, saved).unwrap();
        assert_eq!(board.stringForType(kind).unwrap().to_string(), "newer");
        board.clearContents();
    }
}

#[cfg(windows)]
mod system {
    use clipboard_win::{raw, Clipboard, EnumFormats};

    pub type Snapshot = Vec<(u32, Vec<u8>)>;

    fn open() -> Result<Clipboard, String> {
        Clipboard::new_attempts(20).map_err(|_| "Clipboard is busy.".into())
    }

    pub fn replace(text: &str) -> Result<(u64, Snapshot), String> {
        let guard = open()?;
        // Copy memory-backed formats, including Unicode, HTML, RTF, file lists and DIBs.
        // GDI handles and private objects cannot be copied as bytes.
        let mut snapshot = Vec::new();
        for format in EnumFormats::new() {
            if !matches!(format, 1 | 6..=8 | 10..=13 | 15..=17 | 0xc000..=0xffff) {
                continue;
            }
            let mut bytes = Vec::new();
            if raw::get_vec(format, &mut bytes).is_ok() && !bytes.is_empty() {
                snapshot.push((format, bytes));
            }
        }
        raw::set_string(text).map_err(|_| "Could not copy the transcript.")?;
        // CloseClipboard adds synthesized text formats and advances the sequence.
        // Reopen before sampling it so an intervening copy cannot be pasted instead.
        drop(guard);
        let _guard = open()?;
        let mut current = Vec::new();
        if raw::get_string(&mut current).is_err() || current != text.as_bytes() {
            return Err("The clipboard changed during dictation.".into());
        }
        let change = raw::seq_num().ok_or("Clipboard sequence unavailable.")?;
        Ok((change.get() as u64, snapshot))
    }

    pub fn restore(change: u64, snapshot: Snapshot) -> Result<(), String> {
        let _guard = open()?;
        if raw::seq_num().is_some_and(|id| id.get() as u64 == change) {
            raw::empty().map_err(|_| "Could not clear the clipboard.")?;
            for (format, bytes) in snapshot {
                raw::set_without_clear(format, &bytes).map_err(|_| "Could not restore the clipboard.")?;
            }
        }
        Ok(())
    }
}
