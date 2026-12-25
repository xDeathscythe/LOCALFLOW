// macOS: a non-activating panel works above another app, and above its full-screen space, without activating LocalFlow.
// Tauri creates plain windows, so the floating windows become panels before they are first shown.
use objc2::{runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel}, sel, ClassType};
use objc2_app_kit::{NSPanel, NSWindow, NSWindowAnimationBehavior, NSWindowCollectionBehavior, NSWindowStyleMask};
use std::sync::OnceLock;

#[allow(deprecated)] // The field belongs to the window library, so there is no typed access to it.
extern "C-unwind" fn focusable(this: &AnyObject, _: Sel) -> Bool { unsafe { *this.get_ivar::<Bool>("focusable") } }
extern "C-unwind" fn no(_: &AnyObject, _: Sel) -> Bool { Bool::NO }
fn class() -> &'static AnyClass {
    static CLASS: OnceLock<&'static AnyClass> = OnceLock::new();
    CLASS.get_or_init(|| {
        let mut builder = ClassBuilder::new(c"LocalFlowPanel", NSPanel::class()).expect("The panel class is registered once");
        // The window library keeps this field in its own window class, so both classes have the same layout.
        builder.add_ivar::<Bool>(c"focusable");
        unsafe {
            builder.add_method(sel!(canBecomeKeyWindow), focusable as extern "C-unwind" fn(_, _) -> _);
            builder.add_method(sel!(canBecomeMainWindow), no as extern "C-unwind" fn(_, _) -> _);
        }
        builder.register()
    })
}
pub fn convert(window: &NSWindow, full_screen: bool) -> Result<(), String> {
    let object: &AnyObject = window.as_ref();
    let field = |class: &AnyClass| class.instance_variable(c"focusable").map(|field| field.offset());
    // The web view observes its window, which puts the system's NSKVONotifying_ class in front of the original one.
    if !matches!(object.class().name().to_bytes(), b"TaoWindow" | b"NSKVONotifying_TaoWindow") || object.class().instance_size() != class().instance_size() || field(object.class()) != field(class()) {
        return Err(format!("The panel does not match the window class {:?}.", object.class().name()));
    }
    unsafe { AnyObject::set_class(object, class()); }
    window.setStyleMask(window.styleMask() | NSWindowStyleMask::NonactivatingPanel);
    window.setHidesOnDeactivate(false);
    // The pages have their own springs; the system would add its fade when the window order changes.
    window.setAnimationBehavior(NSWindowAnimationBehavior::None);
    let mut behavior = NSWindowCollectionBehavior::CanJoinAllSpaces | NSWindowCollectionBehavior::IgnoresCycle;
    if full_screen {
        behavior |= NSWindowCollectionBehavior::FullScreenAuxiliary;
        window.setCanHide(false);
    }
    window.setCollectionBehavior(behavior);
    Ok(())
}
pub fn focus(window: &NSWindow) -> Result<(), String> {
    window.orderFrontRegardless();
    window.makeKeyWindow();
    Ok(())
}
// macOS returns the keyboard to the previous window only when the key window leaves the screen.
pub fn release(window: &NSWindow) -> Result<(), String> {
    window.orderOut(None);
    window.orderFrontRegardless();
    Ok(())
}
pub fn on_main(window: &tauri::WebviewWindow, action: fn(&NSWindow) -> Result<(), String>) -> Result<(), String> {
    let (send, receive) = std::sync::mpsc::channel();
    let target = window.clone();
    window.run_on_main_thread(move || {
        let result = target.ns_window().map_err(|e| e.to_string())
            .and_then(|pointer| action(unsafe { &*(pointer as *const NSWindow) }));
        let _ = send.send(result);
    }).map_err(|e| e.to_string())?;
    receive.recv().map_err(|e| e.to_string())?
}
