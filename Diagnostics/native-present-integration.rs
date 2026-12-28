#[path = "latest_present.rs"] mod latest_present; mod dlssfg { #[derive(PartialEq)] pub enum Generator {Fsr} pub fn running()->Option<Generator>{None} }
#[derive(Clone, Copy)]
struct PresentStamp {
    path: &'static str,
    index: u32,
    panels: u8,
    fence: u64,
    sync: u32,
    flags: u32,
    fsr: bool,
}

thread_local! {
    static PRESENT_STAMP: std::cell::Cell<Option<PresentStamp>> = const { std::cell::Cell::new(None) };
}

/// Only report a call still on the faulting thread's stack.
pub fn write_present_context(out: &mut dyn std::fmt::Write) {
    if let Ok(Some(s)) = PRESENT_STAMP.try_with(std::cell::Cell::get) {
        let _ = write!(out,
            "larp: DXGI Present path={} buffer={} fsr={} f9={} f10={} shaders={} alert={} fence={} sync={} flags={:#x}",
            s.path, s.index, s.fsr, s.panels & 2 != 0, s.panels & 1 != 0,
            s.panels & 4 != 0, s.panels & 8 != 0, s.fence, s.sync, s.flags);
    }
}

#[cfg(windows)]
static PROCESS_PRESENT: latest_present::History = latest_present::History::new();

pub(crate) fn write_local_or_latest_present(out: &mut dyn std::fmt::Write) {
    if PRESENT_STAMP.try_with(std::cell::Cell::get).ok().flatten().is_some() {
        write_present_context(out);
        return;
    }
    #[cfg(windows)]
    PROCESS_PRESENT.write(unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount64() } as u32, out);
}

#[cfg(windows)]
pub(crate) fn track_native_present(
    path: &'static str, index: u32, panels: u8, fence: u64, sync: u32, flags: u32,
    call: impl FnOnce() -> windows::core::HRESULT,
) -> windows::core::HRESULT {
    let code = match path { "direct" => 0, "fsr-real" => 1, "fsr-extra" => 2, _ => 3 };
    track_present(path, index, panels, fence, sync, flags, || {
        // SAFETY: parameterless read of the monotonic Windows uptime counter.
        let id = PROCESS_PRESENT.enter(unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount64() } as u32, code, index);
        let hr = call();
        PROCESS_PRESENT.returned(id, hr.0);
        hr
    })
}

pub(crate) fn track_present<T>(
    path: &'static str, index: u32, panels: u8, fence: u64, sync: u32, flags: u32,
    call: impl FnOnce() -> T,
) -> T {
    struct Restore(Option<PresentStamp>);
    impl Drop for Restore {
        fn drop(&mut self) {
            PRESENT_STAMP.set(self.0);
        }
    }
    let fsr = crate::dlssfg::running() == Some(crate::dlssfg::Generator::Fsr);
    let stamp = PresentStamp { path, index, panels, fence, sync, flags, fsr };
    let _guard = Restore(PRESENT_STAMP.replace(Some(stamp)));
    call()
}


#[cfg(test)] mod integration {
use super::*;
fn read()->String {let mut s=String::new();write_local_or_latest_present(&mut s);s}
#[test] fn exact_local_and_async_paths_differ(){
    let hr=track_native_present("direct",3,2,7,0,512,||{
        assert!(read().contains("DXGI Present path=direct buffer=3"));
        let t=std::thread::spawn(read).join().unwrap();
        assert!(t.contains("not fault-thread context"));assert!(t.contains("path=direct buffer=3"));
        windows::core::HRESULT(1)
    });assert_eq!(hr.0,1);let after=read();assert!(after.contains("hr=0x00000001"));
}
#[test] fn direct_negative_hresult_is_unchanged(){
    let expected=0x887a0005u32 as i32;
    assert_eq!(track_native_present("direct",1,0,0,0,0,||windows::core::HRESULT(expected)).0,expected);
    assert!(read().contains("hr=0x887a0005"));
}
#[test] fn nested_presents_restore_outer_fault_thread_context(){
    let _=track_native_present("direct",0,0,0,0,0,||{
        assert!(read().contains("DXGI Present path=direct"));let _=track_native_present("fsr-extra",1,0,0,0,0,||{
          assert!(read().contains("DXGI Present path=fsr-extra"));windows::core::HRESULT(0)});
        assert!(read().contains("DXGI Present path=direct"));windows::core::HRESULT(0)
    });assert!(read().contains("not fault-thread context"));
}
}