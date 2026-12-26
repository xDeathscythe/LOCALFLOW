use serde_json::Value;
#[cfg(windows)]
use std::sync::Mutex;

// Points are [distance from the right edge, y], so the shape stays valid while the window changes its width.
#[cfg(windows)]
static SHAPE: Mutex<Vec<[f64; 2]>> = Mutex::new(Vec::new());

// Windows clips the notch, both its picture and its hit area, to the painted shape.
// Other platforms keep the rectangular window.
#[cfg_attr(not(windows), allow(unused_variables))]
pub fn apply(window: &tauri::WebviewWindow, value: &Value) -> Result<(), String> {
    #[cfg(windows)]
    {
        let polygon = value["polygon"].as_array().ok_or("Missing edge geometry")?;
        if !(3..=128).contains(&polygon.len()) { return Err("Invalid edge geometry".into()); }
        let coordinate = |value: &Value| value.as_f64()
            .filter(|number| (-400.0..=1200.0).contains(number)).ok_or("Invalid edge geometry");
        *SHAPE.lock().unwrap() = polygon.iter()
            .map(|point| Ok([coordinate(&point[0])?, coordinate(&point[1])?]))
            .collect::<Result<Vec<_>, String>>()?;
        refresh(window)?;
    }
    Ok(())
}

// Moves the last shape to the current right edge.
#[cfg(windows)]
pub fn refresh(window: &tauri::WebviewWindow) -> Result<(), String> {
    use windows::Win32::{Foundation::POINT, Graphics::Gdi::*};
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let width = window.inner_size().map_err(|e| e.to_string())?.width as f64;
    let points: Vec<POINT> = SHAPE.lock().unwrap().iter()
        .map(|[inset, y]| POINT { x: (width - inset * scale).round() as i32, y: (y * scale).round() as i32 }).collect();
    if points.is_empty() { return Ok(()); }
    unsafe {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        let region = CreatePolygonRgn(&points, WINDING);
        if region.is_invalid() { return Err("Could not shape the notch".into()); }
        // Windows owns the successful region. Geometry changes, never HWND bounds per frame.
        if SetWindowRgn(hwnd, Some(region), false) == 0 {
            let _ = DeleteObject(region.into());
            return Err("Could not update the notch hit area".into());
        }
    }
    Ok(())
}
