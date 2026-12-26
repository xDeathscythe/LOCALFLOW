use super::calls;
use serde_json::{json, Value};
use std::{collections::HashMap, path::Path};
use windows::{
    core::{w, Interface, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Devices::FunctionDiscovery::PKEY_Device_FriendlyName,
        Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0},
        Media::Audio::*,
        Storage::FileSystem::*,
        System::{
            Com::{StructuredStorage::*, *},
            Diagnostics::ToolHelp::*,
            Registry::*,
            Threading::*,
        },
    },
};

pub struct Com;
impl Com {
    pub fn new() -> Result<Self, String> {
        unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok() }.map_err(|e| e.to_string())?;
        Ok(Self)
    }
}
impl Drop for Com {
    fn drop(&mut self) {
        unsafe { CoUninitialize() };
    }
}

pub fn init() -> Result<Com, String> {
    Com::new()
}

pub struct Handle(pub HANDLE);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

/// The selected application, to notice when it quits.
pub struct Process(Handle);
impl Process {
    pub fn open(pid: u32) -> Option<Self> {
        let access = PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE;
        unsafe { OpenProcess(access, false, pid) }.ok().map(|handle| Self(Handle(handle)))
    }
    pub fn ended(&self) -> bool {
        unsafe { WaitForSingleObject(self.0 .0, 0) == WAIT_OBJECT_0 }
    }
}

pub unsafe fn owned_string(value: PWSTR) -> String {
    let text = value.to_string().unwrap_or_default();
    CoTaskMemFree(Some(value.0.cast()));
    text
}

pub unsafe fn enumerator() -> windows::core::Result<IMMDeviceEnumerator> {
    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
}

pub unsafe fn device_id(device: &IMMDevice) -> windows::core::Result<String> {
    Ok(owned_string(device.GetId()?))
}

pub unsafe fn default_id(flow: EDataFlow) -> windows::core::Result<String> {
    // Browsers and most applications play on the ordinary output, not on the one for calls.
    let role = if flow == eRender { eMultimedia } else { eCommunications };
    device_id(&enumerator()?.GetDefaultAudioEndpoint(flow, role)?)
}

pub fn process_path(pid: u32) -> Option<String> {
    unsafe {
        let handle = Handle(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?);
        let mut path = vec![0u16; 32768];
        let mut size = path.len() as u32;
        QueryFullProcessImageNameW(
            handle.0,
            PROCESS_NAME_WIN32,
            PWSTR(path.as_mut_ptr()),
            &mut size,
        )
        .ok()?;
        Some(String::from_utf16_lossy(&path[..size as usize]))
    }
}

/// The product name of an executable, as Windows shows it in the volume mixer.
fn description(path: &str) -> Option<String> {
    unsafe {
        let file = HSTRING::from(path);
        let mut data = vec![0u8; GetFileVersionInfoSizeW(&file, None) as usize];
        GetFileVersionInfoW(&file, None, data.len() as u32, data.as_mut_ptr().cast()).ok()?;
        let (mut value, mut size) = (std::ptr::null_mut(), 0);
        let found = |name: PCWSTR, value: &mut _, size: &mut _| {
            VerQueryValueW(data.as_ptr().cast(), name, value, size).as_bool() && *size > 0
        };
        if !found(w!("\\VarFileInfo\\Translation"), &mut value, &mut size) || size < 4 {
            return None;
        }
        let language = std::slice::from_raw_parts(value.cast::<u16>(), 2);
        let name = HSTRING::from(format!("\\StringFileInfo\\{:04x}{:04x}\\FileDescription", language[0], language[1]));
        if !found(PCWSTR(name.as_ptr()), &mut value, &mut size) {
            return None;
        }
        let text = String::from_utf16_lossy(std::slice::from_raw_parts(value.cast::<u16>(), size as usize));
        Some(text.trim_end_matches('\0').trim().to_owned()).filter(|text| !text.is_empty())
    }
}

fn application_name(tree: &HashMap<u32, (u32, String)>, pid: u32, executable: &str) -> String {
    description(executable)
        .or_else(|| Path::new(executable).file_name().and_then(|name| name.to_str()).map(str::to_owned))
        .or_else(|| tree.get(&pid).map(|process| process.1.clone()))
        .unwrap_or_else(|| pid.to_string())
}

fn process_tree() -> HashMap<u32, (u32, String)> {
    let mut tree = HashMap::new();
    unsafe {
        let Ok(handle) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return tree;
        };
        let handle = Handle(handle);
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(handle.0, &mut entry).is_ok() {
            loop {
                let size = entry
                    .szExeFile
                    .iter()
                    .position(|c| *c == 0)
                    .unwrap_or(entry.szExeFile.len());
                tree.insert(
                    entry.th32ProcessID,
                    (
                        entry.th32ParentProcessID,
                        String::from_utf16_lossy(&entry.szExeFile[..size]),
                    ),
                );
                if Process32NextW(handle.0, &mut entry).is_err() {
                    break;
                }
            }
        }
    }
    tree
}

fn own_process(tree: &HashMap<u32, (u32, String)>, mut pid: u32) -> bool {
    for _ in 0..64 {
        if pid == std::process::id() {
            return true;
        }
        let Some((parent, _)) = tree.get(&pid) else {
            break;
        };
        if *parent == pid || *parent == 0 {
            break;
        }
        pid = *parent;
    }
    false
}

// Group Chromium-style child audio processes by executable identity, never by UI text.
fn application_pid(tree: &HashMap<u32, (u32, String)>, mut pid: u32) -> u32 {
    for _ in 0..64 {
        let Some((parent, name)) = tree.get(&pid) else {
            break;
        };
        let Some((_, parent_name)) = tree.get(parent) else {
            break;
        };
        // Teams and others play audio from an embedded WebView2 that belongs to them.
        let helper = name.eq_ignore_ascii_case("msedgewebview2.exe") || name.eq_ignore_ascii_case(parent_name);
        if *parent == pid || !helper || parent_name.eq_ignore_ascii_case("svchost.exe") {
            break;
        }
        pid = *parent;
    }
    pid
}

struct Session {
    id: String,
    pid: u32,
    active: bool,
}
unsafe fn sessions(device: &IMMDevice) -> windows::core::Result<Vec<Session>> {
    let audio: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None)?;
    let list = audio.GetSessionEnumerator()?;
    let mut result = Vec::new();
    for index in 0..list.GetCount()? {
        let control: IAudioSessionControl2 = list.GetSession(index)?.cast()?;
        let pid = control.GetProcessId()?;
        if pid != 0 {
            result.push(Session {
                id: owned_string(control.GetSessionInstanceIdentifier()?),
                pid,
                active: control.GetState()? == AudioSessionStateActive,
            });
        }
    }
    Ok(result)
}

/// Process and device of every active session in one direction.
unsafe fn active(manager: &IMMDeviceEnumerator, flow: EDataFlow) -> windows::core::Result<Vec<(u32, String)>> {
    let endpoints = manager.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)?;
    let mut result = Vec::new();
    for index in 0..endpoints.GetCount()? {
        let device = endpoints.Item(index)?;
        let id = device_id(&device)?;
        // One broken device must not hide a call on another one.
        let found = sessions(&device).unwrap_or_default();
        result.extend(found.into_iter().filter(|session| session.active).map(|session| (session.pid, id.clone())));
    }
    Ok(result)
}

/// `service` names a known meeting application or the meeting in the open browser tab; other calls have none.
fn candidates(tree: &HashMap<u32, (u32, String)>, capture: &[(u32, String)], render: &[(u32, String)], browser: bool) -> Vec<Value> {
    let mut capturing: Vec<(u32, &String)> = Vec::new();
    for (pid, device) in capture.iter().filter(|(pid, _)| !own_process(tree, *pid)) {
        let root = application_pid(tree, *pid);
        if capturing.iter().all(|(known, _)| *known != root) {
            capturing.push((root, device));
        }
    }
    let ids = calls(&capturing.iter().map(|(pid, _)| *pid).collect::<Vec<_>>());
    capturing
        .into_iter()
        .zip(ids)
        .map(|((pid, device), id)| {
            let executable = process_path(pid).unwrap_or_default();
            let audible = render.iter().any(|(other, _)| application_pid(tree, *other) == pid);
            let service = tree.get(&pid).filter(|_| audible).and_then(|(_, name)| super::apps::identify(pid, name, browser));
            json!({"callId":id,"processId":pid,"application":application_name(tree, pid, &executable),"service":service,"executable":executable,
                "microphoneDeviceId":device,"capture":true,"render":audible})
        })
        .collect()
}

pub fn detect(browser: bool) -> Result<Value, String> {
    let _com = Com::new()?;
    let result = || -> windows::core::Result<Vec<Value>> {
        unsafe {
            let manager = enumerator()?;
            let capture = active(&manager, eCapture)?;
            if capture.is_empty() {
                return Ok(candidates(&HashMap::new(), &[], &[], false));
            }
            Ok(candidates(&process_tree(), &capture, &active(&manager, eRender)?, browser))
        }
    };
    Ok(json!({"candidates":result().map_err(|e| e.to_string())?}))
}

fn consent(root: HKEY, folder: &str) -> Option<String> {
    let path = HSTRING::from(format!("Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\{folder}"));
    let mut text = [0u16; 32];
    let mut size = size_of_val(&text) as u32;
    unsafe { RegGetValueW(root, &path, w!("Value"), RRF_RT_REG_SZ, None, Some(text.as_mut_ptr().cast()), Some(&mut size)) }
        .is_ok()
        .then(|| String::from_utf16_lossy(&text[..(size as usize / 2).saturating_sub(1)]))
}

/// Windows has one switch for all desktop applications and never asks for them.
fn permissions() -> Value {
    let values = [
        consent(HKEY_LOCAL_MACHINE, "microphone"),
        consent(HKEY_CURRENT_USER, "microphone"),
        consent(HKEY_CURRENT_USER, "microphone\\NonPackaged"),
    ];
    let microphone = if values.iter().flatten().any(|value| value == "Deny") {
        "denied"
    } else if values.iter().flatten().any(|value| value == "Allow") {
        "granted"
    } else {
        "unknown"
    };
    json!({"microphone":microphone,"systemAudio":"granted"})
}

pub fn request_permission(_: &str) -> Result<Value, String> {
    Ok(permissions())
}

pub fn settings_url(kind: &str) -> &'static str {
    if kind == "microphone" { "ms-settings:privacy-microphone" } else { "ms-settings:sound" }
}

pub fn probe() -> Result<Value, String> {
    let _com = Com::new()?;
    let process_loopback = super::audio::process_loopback_support();
    let tree = process_tree();
    let mut devices = Vec::new();
    let (mut listed, mut capture, mut render) = (Vec::new(), Vec::new(), Vec::new());
    let mut warnings = Vec::new();
    unsafe {
        let manager = enumerator().map_err(|e| e.to_string())?;
        for (flow, kind) in [(eCapture, "microphone"), (eRender, "remote")] {
            let default = default_id(flow).unwrap_or_default();
            let endpoints = manager
                .EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)
                .map_err(|e| e.to_string())?;
            for index in 0..endpoints.GetCount().map_err(|e| e.to_string())? {
                let device = endpoints.Item(index).map_err(|e| e.to_string())?;
                let id = device_id(&device).map_err(|e| e.to_string())?;
                let label = (|| -> windows::core::Result<String> {
                    let store = device.OpenPropertyStore(STGM_READ)?;
                    let property = store.GetValue(&PKEY_Device_FriendlyName)?;
                    PropVariantToStringAlloc(&property).map(|value| owned_string(value))
                })()
                .unwrap_or_else(|_| id.clone());
                devices.push(json!({"id":id,"label":label,"source":kind,"default":id == default}));
                let result = sessions(&device).map(|found| {
                    for session in found.into_iter().filter(|session| !own_process(&tree, session.pid)) {
                        let root = application_pid(&tree, session.pid);
                        let executable = process_path(root).unwrap_or_default();
                        if session.active {
                            if kind == "microphone" { &mut capture } else { &mut render }.push((session.pid, id.clone()));
                        }
                        listed.push(json!({
                            "id":session.id,"deviceId":id,"source":kind,"processId":root,"audioProcessId":session.pid,
                            "application":application_name(&tree, root, &executable),"executable":executable,"active":session.active
                        }));
                    }
                });
                if let Err(error) = result {
                    warnings.push(format!("Audio sessions on {label}: {error}"));
                }
            }
        }
    }
    Ok(
        json!({"supported":true,"platform":"windows","permissions":permissions(),"processLoopback":process_loopback.is_ok(),"processLoopbackError":process_loopback.err(),"processLoopbackMinimumWindowsBuild":20348,"devices":devices,"sessions":listed,
            "candidates":super::audible(candidates(&tree, &capture, &render, false)),"warnings":warnings}),
    )
}

#[cfg(test)]
mod tests {
    #[test]
    #[ignore = "Requires a foreground Google Meet call in Aera with both audio streams active"]
    fn aera_meet_activity() {
        let result = super::detect(true).expect("Windows audio activity");
        assert!(result["candidates"].as_array().unwrap().iter().any(|call| call["service"] == "Google Meet" && call["executable"].as_str().unwrap().to_ascii_lowercase().ends_with("\\aera.exe")));
    }

    #[test]
    fn applications_are_named_by_their_description() {
        let explorer = format!("{}\\explorer.exe", std::env::var("WINDIR").unwrap());
        assert_eq!(super::description(&explorer).as_deref(), Some("Windows Explorer"));
        assert_eq!(super::description("C:\\missing.exe"), None);
    }

    #[test]
    fn embedded_browsers_belong_to_their_application() {
        let tree = [(1, (0, "explorer.exe")), (2, (1, "ms-teams.exe")), (3, (2, "msedgewebview2.exe")), (4, (3, "msedgewebview2.exe")), (5, (1, "chrome.exe")), (6, (5, "chrome.exe"))]
            .map(|(pid, (parent, name))| (pid, (parent, name.to_owned())))
            .into();
        assert_eq!([4, 6, 2].map(|pid| super::application_pid(&tree, pid)), [2, 5, 2]);
    }

    #[test]
    fn detection_reports_only_other_applications() {
        let result = super::detect(true).expect("Windows audio sessions");
        for candidate in result["candidates"].as_array().unwrap() {
            assert_eq!(candidate["capture"], true);
            assert_ne!(candidate["processId"], std::process::id());
        }
    }

    #[test]
    fn probe_does_not_open_capture_streams() {
        let result = super::probe().expect("Windows audio enumeration");
        assert!(result["devices"].is_array());
        for candidate in result["candidates"].as_array().unwrap() {
            assert_eq!(candidate["confirmedCall"], false);
        }
    }
}
