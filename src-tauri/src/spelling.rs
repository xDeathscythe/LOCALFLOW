//! Spelling suggestions for the own menu of the page editor, from the spell checker of the system: NSSpellChecker on
//! macOS, the Windows spell checking API (ISpellChecker) on Windows. Words added here go into the system's user
//! dictionary, so the red underline of the web view disappears as well.
use serde_json::{json, Value};

/// One word without spaces, at most 64 letters; the language is a tag such as "en-US".
fn input(args: &Value) -> Result<(String, String), String> {
    let word = args["word"].as_str().map(str::trim).filter(|word| !word.is_empty() && word.chars().count() <= 64 && !word.chars().any(char::is_whitespace)).ok_or("Invalid word.")?;
    let language: String = args["language"].as_str().unwrap_or("").chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(20).collect();
    Ok((word.to_owned(), language))
}

pub async fn dispatch(app: &tauri::AppHandle, method: &str, args: &Value) -> Result<Value, String> {
    let (word, language) = input(args)?;
    let learn = match method { "spell-check" => false, "spell-learn" => true, _ => return Err("Unknown spelling method.".into()) };
    run(app, word, language, learn).await
}

#[cfg(target_os = "macos")]
async fn run(app: &tauri::AppHandle, word: String, language: String, learn: bool) -> Result<Value, String> {
    use objc2_app_kit::NSSpellChecker;
    use objc2_foundation::{NSNotFound, NSRange, NSString};
    // AppKit's spell checker belongs to the main thread.
    let (send, receive) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let checker = NSSpellChecker::sharedSpellChecker();
        let text = NSString::from_str(&word);
        let wanted = (!language.is_empty()).then(|| NSString::from_str(&language.replace('-', "_")));
        // A language the system does not have falls back to the automatic choice.
        let language = wanted.filter(|tag| checker.availableLanguages().iter().any(|known| known.to_string().eq_ignore_ascii_case(&tag.to_string()) || known.to_string().split('_').next() == tag.to_string().split('_').next()));
        let result = if learn {
            checker.learnWord(&text);
            Value::Null
        } else {
            let found = unsafe { checker.checkSpellingOfString_startingAt_language_wrap_inSpellDocumentWithTag_wordCount(&text, 0, language.as_deref(), false, 0, std::ptr::null_mut()) };
            if found.location == NSNotFound as usize || found.length == 0 {
                json!({ "misspelled": false, "suggestions": [] })
            } else {
                let guesses = checker.guessesForWordRange_inString_language_inSpellDocumentWithTag(NSRange::new(0, text.length()), &text, language.as_deref(), 0);
                let suggestions: Vec<String> = guesses.map(|list| list.iter().take(8).map(|item| item.to_string()).collect()).unwrap_or_default();
                json!({ "misspelled": true, "suggestions": suggestions })
            }
        };
        let _ = send.send(result);
    }).map_err(|e| e.to_string())?;
    receive.await.map_err(|_| "The spell checker did not answer.".to_owned())
}

#[cfg(windows)]
async fn run(_app: &tauri::AppHandle, word: String, language: String, learn: bool) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::core::{HSTRING, PWSTR};
        use windows::Win32::Globalization::{ISpellCheckerFactory, ISpellingError, SpellCheckerFactory};
        use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let work = || -> windows::core::Result<Value> {
            let factory: ISpellCheckerFactory = CoCreateInstance(&SpellCheckerFactory, None, CLSCTX_INPROC_SERVER)?;
            // The language of the page, else the one of Windows, else English.
            let mut tag = if language.is_empty() { String::new() } else { language.clone() };
            if tag.is_empty() || !factory.IsSupported(&HSTRING::from(&tag))?.as_bool() {
                let mut buffer = [0u16; 85];
                let length = windows::Win32::Globalization::GetUserDefaultLocaleName(&mut buffer);
                tag = String::from_utf16_lossy(&buffer[..(length.max(1) as usize - 1)]);
                if tag.is_empty() || !factory.IsSupported(&HSTRING::from(&tag))?.as_bool() { tag = "en-US".into(); }
            }
            let checker = factory.CreateSpellChecker(&HSTRING::from(&tag))?;
            let text = HSTRING::from(&word);
            if learn { checker.Add(&text)?; return Ok(Value::Null); }
            let errors = checker.Check(&text)?;
            let mut first: Option<ISpellingError> = None;
            let _ = errors.Next(&mut first);
            if first.is_none() { return Ok(json!({ "misspelled": false, "suggestions": [] })); }
            let list = checker.Suggest(&text)?;
            let mut suggestions = Vec::new();
            loop {
                let mut item = [PWSTR::null()];
                let mut fetched = 0u32;
                if list.Next(&mut item, Some(&mut fetched)).is_err() || fetched == 0 { break; }
                suggestions.push(item[0].to_string().unwrap_or_default());
                CoTaskMemFree(Some(item[0].0 as _));
                if suggestions.len() >= 8 { break; }
            }
            Ok(json!({ "misspelled": true, "suggestions": suggestions }))
        };
        work().map_err(|error| error.to_string())
    }).await.map_err(|e| e.to_string())?
}

#[cfg(not(any(windows, target_os = "macos")))]
async fn run(_app: &tauri::AppHandle, _word: String, _language: String, _learn: bool) -> Result<Value, String> {
    Err("No spell checker on this system.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn words_only() {
        assert_eq!(input(&json!({"word":" teh ","language":"en-US"})).unwrap(), ("teh".into(), "en-US".into()));
        assert!(input(&json!({"word":"two words"})).is_err());
        assert!(input(&json!({"word":""})).is_err());
        assert!(input(&json!({"word":"x".repeat(65)})).is_err());
        assert_eq!(input(&json!({"word":"a","language":"en;rm -rf"})).unwrap().1, "enrm-rf");
    }
}
