//! "Current location" of place properties. On macOS the position comes from CoreLocation, because WKWebView grants
//! page geolocation only through a private delegate that the web view of the shell does not have; macOS asks the user
//! once with the text NSLocationUsageDescription of Info.plist. On Windows the page uses the web view's geolocation,
//! which WebView2 asks Windows for (native.rs allows it for the own page only); this call answers null there.
use serde_json::Value;

#[cfg(target_os = "macos")]
pub async fn current(app: &tauri::AppHandle) -> Result<Value, String> {
    use objc2::rc::Retained;
    use objc2_core_location::{CLAuthorizationStatus, CLLocationManager};
    use std::cell::RefCell;
    thread_local! { static MANAGER: RefCell<Option<Retained<CLLocationManager>>> = const { RefCell::new(None) }; }
    // CoreLocation delivers to the run loop of the thread that made the manager: the main thread.
    let on_main = |work: Box<dyn FnOnce() -> Value + Send>| {
        let (send, receive) = tokio::sync::oneshot::channel();
        let posted = app.run_on_main_thread(move || { let _ = send.send(work()); });
        async move { posted.map_err(|e| e.to_string())?; receive.await.map_err(|_| "Location stopped.".to_owned()) }
    };
    let started = on_main(Box::new(|| MANAGER.with(|slot| {
        if !unsafe { CLLocationManager::locationServicesEnabled_class() } { return Value::from("off"); }
        let mut slot = slot.borrow_mut();
        let manager = slot.get_or_insert_with(|| unsafe { CLLocationManager::new() });
        unsafe { manager.requestWhenInUseAuthorization(); manager.startUpdatingLocation(); }
        Value::Null
    }))).await?;
    if started == "off" { return Err("off".into()); }
    let stop = || on_main(Box::new(|| MANAGER.with(|slot| { if let Some(manager) = slot.borrow().as_ref() { unsafe { manager.stopUpdatingLocation() } } Value::Null })));
    let begun = std::time::Instant::now();
    loop {
        let state = on_main(Box::new(|| MANAGER.with(|slot| {
            let slot = slot.borrow(); let Some(manager) = slot.as_ref() else { return Value::Null };
            let status = unsafe { manager.authorizationStatus() };
            let place = unsafe { manager.location() }.filter(|place| unsafe { place.timestamp() }.timeIntervalSinceNow() > -300.0).map(|place| {
                let point = unsafe { place.coordinate() };
                serde_json::json!({ "lat": point.latitude, "lon": point.longitude, "accuracy": unsafe { place.horizontalAccuracy() } })
            });
            serde_json::json!({ "status": status.0, "place": place })
        }))).await?;
        let status = state["status"].as_i64().unwrap_or(-1) as i32;
        if status == CLAuthorizationStatus::Denied.0 || status == CLAuthorizationStatus::Restricted.0 { let _ = stop().await; return Err("denied".into()); }
        if state["place"].is_object() { let _ = stop().await; return Ok(state["place"].clone()); }
        // Waiting for the user's answer may take a while; once allowed, a position comes within seconds.
        let limit = if status == CLAuthorizationStatus::NotDetermined.0 { 90 } else { 20 };
        if begun.elapsed().as_secs() > limit { let _ = stop().await; return Err("timeout".into()); }
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
    }
}

#[cfg(not(target_os = "macos"))]
pub async fn current(_app: &tauri::AppHandle) -> Result<Value, String> {
    Ok(Value::Null)
}
