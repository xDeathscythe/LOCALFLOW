//! Only for the window tests (tests/native-notes.cjs) on Windows and macOS: with LOCALFLOW_TEST_DRIVER=1 and a separate
//! profile in LOCALFLOW_USER_DATA the shell reads commands from its standard input and answers on standard output with
//! lines that start with "LOCALFLOW_TEST ". It runs a script in a window, lists the windows, uses the tray menu and
//! answers the next file dialog. Without both variables none of this listens, and test_reply refuses.
use serde_json::{json, Value};
use std::{io::{BufRead, Write}, sync::Mutex};
use tauri::Manager;

static DIALOGS: Mutex<Vec<Value>> = Mutex::new(Vec::new());

pub fn enabled() -> bool {
    std::env::var_os("LOCALFLOW_TEST_DRIVER").is_some_and(|value| value == "1") && std::env::var_os("LOCALFLOW_USER_DATA").is_some()
}
/// The answer the test gave for the next open or save dialog, instead of showing one.
pub fn dialog() -> Option<Value> {
    if !enabled() { return None; }
    let mut answers = DIALOGS.lock().unwrap();
    (!answers.is_empty()).then(|| answers.remove(0))
}
fn answer(packet: Value) {
    let mut output = std::io::stdout().lock();
    let _ = writeln!(output, "LOCALFLOW_TEST {packet}");
    let _ = output.flush();
}
pub fn start(app: &tauri::AppHandle) {
    if !enabled() { return; }
    let app = app.clone();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            let Ok(packet) = serde_json::from_str::<Value>(&line) else { continue };
            let id = packet["id"].clone();
            let result: Result<Option<Value>, String> = match packet["command"].as_str().unwrap_or("") {
                // The reply comes from the page itself through test_reply.
                "eval" => match app.get_webview_window(packet["window"].as_str().unwrap_or("main")) {
                    Some(window) => {
                        let script = format!(
                            "(async()=>{{const send=value=>window.__TAURI__.core.invoke('test_reply',value);try{{const value=await ({})({});await send({{id:{id},value:value===undefined?null:value,error:null}});}}catch(error){{await send({{id:{id},value:null,error:String(error&&error.stack||error)}});}}}})()",
                            packet["script"].as_str().unwrap_or("()=>null"), packet["arg"]
                        );
                        window.eval(&script).map(|_| None).map_err(|e| e.to_string())
                    }
                    None => Err("No such window.".into()),
                },
                "windows" => Ok(Some(json!(app.webview_windows().iter().map(|(label, window)| json!({
                    "label": label, "visible": window.is_visible().unwrap_or(false), "title": window.title().unwrap_or_default(),
                })).collect::<Vec<_>>()))),
                "tray" => {
                    let present = app.tray_by_id(crate::shell::TRAY).is_some();
                    if let Some(item) = packet["item"].as_str() { crate::shell::chosen(&app, item); }
                    Ok(Some(json!(present)))
                }
                "dialog" => { DIALOGS.lock().unwrap().push(packet["answer"].clone()); Ok(Some(Value::Null)) }
                _ => Err("Unknown test command.".into()),
            };
            match result {
                Ok(Some(value)) => answer(json!({"id": id, "value": value})),
                Ok(None) => {}
                Err(error) => answer(json!({"id": id, "error": error})),
            }
        }
    });
}
#[tauri::command]
pub fn test_reply(id: Value, value: Value, error: Option<String>) -> Result<(), String> {
    if !enabled() { return Err("Unknown command.".into()); }
    answer(match error { Some(error) => json!({"id": id, "error": error}), None => json!({"id": id, "value": value}) });
    Ok(())
}
