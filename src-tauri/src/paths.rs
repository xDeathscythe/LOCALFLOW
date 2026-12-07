use std::path::{Path, PathBuf};
use tauri::Manager;
pub fn webview() -> Result<PathBuf, String> {
    Ok(profile()?.join("webview"))
}
/// WKWebView ignores the data directory and keeps one store per app, so on macOS a selected
/// profile (tests, isolated runs) gets its own store; the default profile keeps the app's store.
#[cfg(target_os = "macos")]
fn data_store() -> Option<[u8; 16]> {
    use sha2::{Digest, Sha256};
    let selected = PathBuf::from(std::env::var_os("LOCALFLOW_USER_DATA")?).canonicalize().ok()?;
    if default_profile().and_then(|path| path.canonicalize().ok()).as_ref() == Some(&selected) {
        return None;
    }
    let hash = Sha256::digest(selected.to_string_lossy().to_lowercase().as_bytes());
    let mut identifier = [0; 16];
    identifier.copy_from_slice(&hash[..16]);
    Some(identifier)
}
/// Browser data of every LocalFlow window belongs to the active profile.
pub trait ProfileWebview: Sized {
    fn profile_webview(self) -> Result<Self, String>;
}
impl<'a, R: tauri::Runtime, M: Manager<R>> ProfileWebview for tauri::WebviewWindowBuilder<'a, R, M> {
    fn profile_webview(self) -> Result<Self, String> {
        let builder = self.data_directory(webview()?);
        #[cfg(target_os = "macos")]
        let builder = match data_store() {
            Some(identifier) => builder.data_store_identifier(identifier),
            None => builder,
        };
        Ok(builder)
    }
}
/// The profile used when LOCALFLOW_USER_DATA is not set.
/// macOS keeps the folder of the earlier LocalFlow app, so notes and settings carry over.
pub fn default_profile() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    return std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Library/Application Support/LocalFlow"));
    #[cfg(not(target_os = "macos"))]
    std::env::var_os("APPDATA").map(|path| PathBuf::from(path).join("localflow"))
}
pub fn profile() -> Result<PathBuf, String> {
    if let Some(path) = std::env::var_os("LOCALFLOW_USER_DATA") {
        return Ok(path.into());
    }
    default_profile().ok_or(if cfg!(target_os = "macos") { "The macOS profile directory is unavailable." } else { "Windows profile directory is unavailable." }.into())
}
pub fn root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Some(root) = std::env::var_os("LOCALFLOW_APP_ROOT") {
        let root = PathBuf::from(root);
        if root.join("desktop/service.cjs").is_file() {
            return Ok(dunce::simplified(&root).to_owned());
        }
        return Err("Invalid LocalFlow runtime directory.".into());
    }
    if cfg!(debug_assertions) {
        return Ok(PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .to_owned());
    }
    let resource = app.path().resource_dir().map_err(|e| e.to_string())?;
    if resource.join("desktop/service.cjs").is_file() {
        // Node cannot resolve verbatim Windows paths returned by the native shell.
        return Ok(dunce::simplified(&resource).to_owned());
    }
    Err("LocalFlow runtime payload is missing. Repair the installation.".into())
}
pub fn node(root: &Path) -> Result<PathBuf, String> {
    let bundled = root.join(if cfg!(windows) { "runtime/node/node.exe" } else { "runtime/node/node" });
    if bundled.is_file() {
        return Ok(bundled);
    }
    if cfg!(debug_assertions) {
        return Ok(if cfg!(windows) { "node.exe" } else { "node" }.into());
    }
    Err("LocalFlow Node runtime is missing. Run npm run runtime:native before packaging.".into())
}
