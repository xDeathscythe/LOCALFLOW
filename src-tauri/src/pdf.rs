use serde_json::Value;
#[cfg(windows)]
use serde_json::json;
#[cfg(windows)]
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
#[cfg(windows)]
use crate::paths::ProfileWebview;
#[cfg(windows)]
pub async fn export(app: &tauri::AppHandle, value: Value) -> Result<Value, String> {
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::*, NavigationCompletedEventHandler,
        PrintToPdfCompletedHandler,
    };
    use windows::core::{Interface, HSTRING};
    let html = value["html"]
        .as_str()
        .filter(|html| html.len() <= 200_000_000)
        .ok_or("Invalid PDF content")?
        .to_owned();
    let path = value["path"].as_str().ok_or("Invalid PDF path")?.to_owned();
    if app.get_webview_window("pdf").is_some() {
        return Err("A PDF export is already running.".into());
    }
    let window = WebviewWindowBuilder::new(
        app,
        "pdf",
        WebviewUrl::External("about:blank".parse().unwrap()),
    )
    .profile_webview()?
    .visible(false)
    .build()
    .map_err(|e| e.to_string())?;
    // WebView2 takes at most 2 MB as text; a longer page is read from a file that is removed again.
    let file = (html.len() > 1_500_000).then(|| std::env::temp_dir().join(format!("localflow-print-{}.html", std::process::id())));
    if let Some(file) = &file { std::fs::write(file, &html).map_err(|e| e.to_string())?; }
    let address = file.as_ref().map(|file| tauri::Url::from_file_path(file).map_err(|_| "Invalid temporary folder")).transpose()?;
    // Inches; the page itself may ask for the same size, but the print settings decide.
    let paper = match value["paper"].as_str() { Some("A3") => Some((11.69, 16.54)), Some("A4") => Some((8.27, 11.69)), Some("A5") => Some((5.83, 8.27)), Some("Letter") => Some((8.5, 11.)), Some("Legal") => Some((8.5, 14.)), Some("Tabloid") => Some((11., 17.)), _ => None };
    let scale = value["scale"].as_f64().map(|scale| scale.clamp(0.1, 2.));
    let (send, receive) = tokio::sync::oneshot::channel();
    let target = path.clone();
    window
        .with_webview(move |platform| {
            let send = std::sync::Arc::new(std::sync::Mutex::new(Some(send)));
            let perform = || -> windows::core::Result<()> {
                unsafe {
                    let view = platform.controller().CoreWebView2()?;
                    view.Settings()?.SetIsScriptEnabled(false)?;
                    let web = view.clone();
                    let reply = send.clone();
                    let completion =
                        NavigationCompletedEventHandler::create(Box::new(move |_, navigation| {
                            let started = (|| -> windows::core::Result<()> {
                                let success =
                                    navigation.ok_or_else(windows::core::Error::from_thread)?;
                                let mut ok = windows::core::BOOL(0);
                                success.IsSuccess(&mut ok)?;
                                if !ok.as_bool() {
                                    return Err(windows::core::Error::from_thread());
                                }
                                let environment = web
                                    .cast::<ICoreWebView2_2>()?
                                    .Environment()?
                                    .cast::<ICoreWebView2Environment6>()?;
                                let settings = environment.CreatePrintSettings()?;
                                if value["landscape"] == true {
                                    settings
                                        .SetOrientation(COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE)?;
                                }
                                if let Some((width, height)) = paper { settings.SetPageWidth(width)?; settings.SetPageHeight(height)?; }
                                if let Some(scale) = scale { settings.SetScaleFactor(scale)?; }
                                settings.SetShouldPrintBackgrounds(true)?;
                                let reply = reply.clone();
                                let callback = PrintToPdfCompletedHandler::create(Box::new(
                                    move |result, ok| {
                                        if let Some(send) = reply.lock().unwrap().take() {
                                            let _ = send.send(
                                                result.map_err(|e| e.to_string()).and_then(|_| {
                                                    if ok {
                                                        Ok(())
                                                    } else {
                                                        Err("PDF export failed.".into())
                                                    }
                                                }),
                                            );
                                        }
                                        Ok(())
                                    },
                                ));
                                web.cast::<ICoreWebView2_7>()?.PrintToPdf(
                                    &HSTRING::from(&target),
                                    &settings,
                                    &callback,
                                )?;
                                Ok(())
                            })();
                            if let Err(error) = started {
                                if let Some(send) = reply.lock().unwrap().take() {
                                    let _ = send.send(Err(error.to_string()));
                                }
                            }
                            Ok(())
                        }));
                    let mut token = 0;
                    view.add_NavigationCompleted(&completion, &mut token)?;
                    match address { Some(address) => view.Navigate(&HSTRING::from(address.as_str()))?, None => view.NavigateToString(&HSTRING::from(html))? }
                    Ok(())
                }
            };
            if let Err(error) = perform() {
                if let Some(send) = send.lock().unwrap().take() {
                    let _ = send.send(Err(error.to_string()));
                }
            }
        })
        .map_err(|e| e.to_string())?;
    let result = tokio::time::timeout(std::time::Duration::from_secs(170), receive).await;
    let _ = window.close();
    if let Some(file) = &file { let _ = std::fs::remove_file(file); }
    result
        .map_err(|_| "PDF export timed out")?
        .map_err(|e| e.to_string())??;
    Ok(json!(path))
}
#[cfg(not(windows))]
pub async fn export(_: &tauri::AppHandle, _: Value) -> Result<Value, String> {
    Err("PDF export is not available on this platform.".into())
}
