// Core Audio objects and properties shared by the macOS probe and recorder.
use objc2::runtime::AnyObject;
use objc2_foundation::NSString;
use std::{
    ffi::c_void,
    ptr::{null, null_mut},
};

pub type ObjectId = u32;
pub const SYSTEM: ObjectId = 1;

const fn code(text: &[u8; 4]) -> u32 {
    u32::from_be_bytes(*text)
}
pub const DEVICES: u32 = code(b"dev#");
pub const DEFAULT_INPUT: u32 = code(b"dIn ");
pub const DEFAULT_OUTPUT: u32 = code(b"dOut");
pub const PROCESSES: u32 = code(b"prs#");
pub const PROCESS_PID: u32 = code(b"ppid");
pub const PROCESS_DEVICES: u32 = code(b"pdv#");
pub const PROCESS_INPUT: u32 = code(b"piri");
pub const PROCESS_OUTPUT: u32 = code(b"piro");
pub const NAME: u32 = code(b"lnam");
pub const DEVICE_UID: u32 = code(b"uid ");
pub const DEVICE_ALIVE: u32 = code(b"livn");
pub const SAMPLE_RATE: u32 = code(b"nsrt");
pub const STREAMS: u32 = code(b"stm#");
pub const TAP_DESCRIPTION: u32 = code(b"tdsc");
pub const GLOBAL: u32 = code(b"glob");
pub const INPUT: u32 = code(b"inpt");
pub const OUTPUT: u32 = code(b"outp");

#[repr(C)]
pub struct Address {
    selector: u32,
    scope: u32,
    element: u32,
}
#[repr(C)]
pub struct Buffer {
    pub channels: u32,
    pub bytes: u32,
    pub data: *const f32,
}
#[repr(C)]
pub struct BufferList {
    pub count: u32,
    pub first: Buffer,
}
#[repr(C)]
pub struct TimeStamp {
    sample_time: f64,
    pub host_time: u64,
    rate_scalar: f64,
    word_clock: u64,
    smpte: [u32; 6],
    pub flags: u32,
    reserved: u32,
}
pub const HOST_TIME_VALID: u32 = 2;
pub type IoProc = unsafe extern "C" fn(
    ObjectId,
    *const TimeStamp,
    *const BufferList,
    *const TimeStamp,
    *mut c_void,
    *const TimeStamp,
    *mut c_void,
) -> i32;
pub type Listener = unsafe extern "C" fn(ObjectId, u32, *const Address, *mut c_void) -> i32;

#[link(name = "CoreAudio", kind = "framework")]
extern "C" {
    fn AudioObjectGetPropertyDataSize(
        object: ObjectId,
        address: *const Address,
        qualifier_size: u32,
        qualifier: *const c_void,
        size: *mut u32,
    ) -> i32;
    fn AudioObjectGetPropertyData(
        object: ObjectId,
        address: *const Address,
        qualifier_size: u32,
        qualifier: *const c_void,
        size: *mut u32,
        data: *mut c_void,
    ) -> i32;
    fn AudioObjectSetPropertyData(
        object: ObjectId,
        address: *const Address,
        qualifier_size: u32,
        qualifier: *const c_void,
        size: u32,
        data: *const c_void,
    ) -> i32;
    fn AudioObjectAddPropertyListener(
        object: ObjectId,
        address: *const Address,
        listener: Listener,
        client: *mut c_void,
    ) -> i32;
    pub fn AudioDeviceCreateIOProcID(
        device: ObjectId,
        callback: IoProc,
        client: *mut c_void,
        id: *mut *mut c_void,
    ) -> i32;
    pub fn AudioDeviceDestroyIOProcID(device: ObjectId, id: *mut c_void) -> i32;
    pub fn AudioDeviceStart(device: ObjectId, id: *mut c_void) -> i32;
    pub fn AudioDeviceStop(device: ObjectId, id: *mut c_void) -> i32;
    pub fn AudioHardwareCreateAggregateDevice(
        description: *const AnyObject,
        device: *mut ObjectId,
    ) -> i32;
    pub fn AudioHardwareDestroyAggregateDevice(device: ObjectId) -> i32;
}

/// Newer or private functions are looked up at run time, so LocalFlow still starts on macOS 11.
pub fn symbol(library: Option<&std::ffi::CStr>, name: &std::ffi::CStr) -> Option<*mut c_void> {
    let pointer = unsafe {
        let handle = match library {
            Some(path) => libc::dlopen(path.as_ptr(), libc::RTLD_LAZY),
            None => libc::RTLD_DEFAULT,
        };
        if handle.is_null() {
            return None;
        }
        libc::dlsym(handle, name.as_ptr())
    };
    (!pointer.is_null()).then_some(pointer)
}

/// Core Audio errors are usually four letters ("nope", "!dev").
pub fn check(status: i32, action: &str) -> Result<(), String> {
    if status == 0 {
        return Ok(());
    }
    let letters = status.to_be_bytes();
    Err(if letters.iter().all(|byte| (32..127).contains(byte)) {
        format!("{action} (Core Audio error '{}').", String::from_utf8_lossy(&letters))
    } else {
        format!("{action} (Core Audio error {status}).")
    })
}

fn address(selector: u32, scope: u32) -> Address {
    Address { selector, scope, element: 0 }
}

/// All values of a property; T must be the plain C type Core Audio documents for it.
pub fn list<T: Copy + Default>(object: ObjectId, selector: u32, scope: u32) -> Vec<T> {
    let address = address(selector, scope);
    let mut size = 0;
    unsafe {
        if AudioObjectGetPropertyDataSize(object, &address, 0, null(), &mut size) != 0 {
            return Vec::new();
        }
        let mut values = vec![T::default(); size as usize / size_of::<T>()];
        size = (values.len() * size_of::<T>()) as u32;
        if AudioObjectGetPropertyData(object, &address, 0, null(), &mut size, values.as_mut_ptr().cast()) != 0 {
            return Vec::new();
        }
        values.truncate(size as usize / size_of::<T>());
        values
    }
}

pub fn get<T: Copy + Default>(object: ObjectId, selector: u32) -> Option<T> {
    let mut value = T::default();
    let mut size = size_of::<T>() as u32;
    let status = unsafe {
        AudioObjectGetPropertyData(object, &address(selector, GLOBAL), 0, null(), &mut size, (&mut value as *mut T).cast())
    };
    (status == 0 && size as usize == size_of::<T>()).then_some(value)
}

pub fn text(object: ObjectId, selector: u32) -> Option<String> {
    let mut value: *mut NSString = null_mut();
    let mut size = size_of::<*mut NSString>() as u32;
    let status = unsafe {
        AudioObjectGetPropertyData(object, &address(selector, GLOBAL), 0, null(), &mut size, (&mut value as *mut *mut NSString).cast())
    };
    if status != 0 {
        return None;
    }
    // The caller owns the returned CFString, which is toll-free bridged.
    unsafe { objc2::rc::Retained::from_raw(value) }
        .map(|value| value.to_string())
        .filter(|value| !value.is_empty())
}

pub fn set_object(object: ObjectId, selector: u32, value: &AnyObject) -> i32 {
    let value: *const AnyObject = value;
    unsafe {
        AudioObjectSetPropertyData(object, &address(selector, GLOBAL), 0, null(), size_of_val(&value) as u32, (&value as *const *const AnyObject).cast())
    }
}

pub fn listen(selector: u32, listener: Listener) {
    unsafe {
        AudioObjectAddPropertyListener(SYSTEM, &address(selector, GLOBAL), listener, null_mut());
    }
}
