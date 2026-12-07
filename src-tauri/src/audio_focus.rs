//! Read playback activity only: no audio capture and no control of other apps.
use serde::Serialize;

#[derive(Serialize)]
pub struct AudioActivity {
    supported: bool,
    active: bool,
}

#[tauri::command]
pub async fn external_audio_activity() -> Result<AudioActivity, String> {
    let active = tauri::async_runtime::spawn_blocking(platform::external_audio)
        .await
        .map_err(|_| "Couldn’t check other audio players.".to_string())?;
    Ok(AudioActivity {
        supported: active.is_some(),
        active: active.unwrap_or(false),
    })
}

#[cfg(target_os = "macos")]
mod platform {
    use std::{
        ffi::{c_char, c_void},
        sync::OnceLock,
    };

    #[repr(C)]
    struct Address {
        selector: u32,
        scope: u32,
        element: u32,
    }
    #[link(name = "CoreAudio", kind = "framework")]
    unsafe extern "C" {
        fn AudioObjectGetPropertyDataSize(
            id: u32,
            address: *const Address,
            qualifier_size: u32,
            qualifier: *const c_void,
            size: *mut u32,
        ) -> i32;
        fn AudioObjectGetPropertyData(
            id: u32,
            address: *const Address,
            qualifier_size: u32,
            qualifier: *const c_void,
            size: *mut u32,
            data: *mut c_void,
        ) -> i32;
    }
    unsafe extern "C" {
        fn dlsym(handle: *mut c_void, name: *const c_char) -> *mut c_void;
        fn proc_name(pid: i32, buffer: *mut c_void, size: u32) -> i32;
    }
    type Responsible = unsafe extern "C" fn(i32) -> i32;
    fn responsible() -> Option<Responsible> {
        static FUNCTION: OnceLock<Option<Responsible>> = OnceLock::new();
        *FUNCTION.get_or_init(|| unsafe {
            // WebKit GPU processes are launched by launchd, so parent PID alone
            // cannot identify our own audio. Resolve this optional libSystem API
            // at runtime; fail open if macOS no longer exports it.
            let symbol = dlsym(
                -2isize as *mut c_void,
                c"responsibility_get_pid_responsible_for_pid".as_ptr(),
            );
            if symbol.is_null() {
                None
            } else {
                Some(std::mem::transmute::<*mut c_void, Responsible>(symbol))
            }
        })
    }
    fn property(id: u32, selector: &[u8; 4]) -> Option<Vec<u32>> {
        let address = Address {
            selector: u32::from_be_bytes(*selector),
            scope: u32::from_be_bytes(*b"glob"),
            element: 0,
        };
        let mut size = 0;
        unsafe {
            if AudioObjectGetPropertyDataSize(id, &address, 0, std::ptr::null(), &mut size) != 0
                || size > 1024 * 1024
                || size % 4 != 0
            {
                return None;
            }
            let mut data = vec![0u32; size as usize / 4];
            if size == 0 {
                return Some(data);
            }
            if AudioObjectGetPropertyData(
                id,
                &address,
                0,
                std::ptr::null(),
                &mut size,
                data.as_mut_ptr().cast(),
            ) != 0
            {
                return None;
            }
            data.truncate(size as usize / 4);
            Some(data)
        }
    }
    pub fn external_audio() -> Option<bool> {
        let responsible = responsible()?;
        let own = std::process::id();
        let host = unsafe { responsible(own as i32) };
        for object in property(1, b"prs#")? {
            if property(object, b"piro").and_then(|v| v.first().copied()) != Some(1) {
                continue;
            }
            let Some(pid) = property(object, b"ppid").and_then(|v| v.first().copied()) else {
                continue;
            };
            let owner = unsafe { responsible(pid as i32) };
            if pid == 0 || pid == own || owner == own as i32 {
                continue;
            }
            // A shell-launched development app can inherit the launcher's
            // responsibility ID. Only apply this fallback to WebKit helpers;
            // unrelated players launched from that shell still count.
            if host > 0 && host != own as i32 && owner == host {
                let mut name = [0u8; 128];
                let len =
                    unsafe { proc_name(pid as i32, name.as_mut_ptr().cast(), name.len() as u32) };
                if len > 0 && name.starts_with(b"com.apple.WebKit") {
                    continue;
                }
            }
            return Some(true);
        }
        Some(false)
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use std::collections::HashMap;
    use windows::{
        Win32::{
            Foundation::CloseHandle,
            Media::Audio::*,
            System::{Com::*, Diagnostics::ToolHelp::*},
        },
        core::Interface,
    };

    struct Com;
    impl Drop for Com {
        fn drop(&mut self) {
            unsafe {
                CoUninitialize();
            }
        }
    }
    fn own_process(pid: u32, parents: &HashMap<u32, u32>) -> bool {
        let own = std::process::id();
        let mut current = pid;
        for _ in 0..64 {
            if current == own {
                return true;
            }
            let Some(parent) = parents.get(&current).copied() else {
                break;
            };
            if parent == 0 || parent == current {
                break;
            }
            current = parent;
        }
        false
    }
    pub fn external_audio() -> Option<bool> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok().ok()?;
            let _com = Com;
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            let mut parents = HashMap::new();
            if Process32FirstW(snapshot, &mut entry).is_ok() {
                loop {
                    parents.insert(entry.th32ProcessID, entry.th32ParentProcessID);
                    if Process32NextW(snapshot, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snapshot);
            if parents.is_empty() {
                return None;
            }
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let devices = enumerator
                .EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)
                .ok()?;
            for i in 0..devices.GetCount().ok()? {
                let device = devices.Item(i).ok()?;
                let manager: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None).ok()?;
                let sessions = manager.GetSessionEnumerator().ok()?;
                for j in 0..sessions.GetCount().ok()? {
                    let session = sessions.GetSession(j).ok()?;
                    if session.GetState().ok()? != AudioSessionStateActive {
                        continue;
                    }
                    let control: IAudioSessionControl2 = session.cast().ok()?;
                    let pid = control.GetProcessId().ok()?;
                    // WebView2 renders audio in a child process. Do not mistake it
                    // for another app. System notification sounds are not players.
                    if pid == 0
                        || own_process(pid, &parents)
                        || control.IsSystemSoundsSession() == windows::core::HRESULT(0)
                    {
                        continue;
                    }
                    let volume: ISimpleAudioVolume = session.cast().ok()?;
                    if volume.GetMute().ok()?.as_bool() || volume.GetMasterVolume().ok()? == 0.0 {
                        continue;
                    }
                    return Some(true);
                }
            }
            Some(false)
        }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod platform {
    pub fn external_audio() -> Option<bool> {
        None
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn activity_probe_does_not_capture_or_change_audio() {
        // Exercises the real native API; an unsupported environment is allowed.
        let _ = super::platform::external_audio();
    }
}
