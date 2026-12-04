#[cfg(not(dev))]
use tauri::Manager;

#[cfg(target_os = "macos")]
mod system_dictionary {
    use std::ffi::{c_char, c_void, CStr};

    type CFStringRef = *const c_void;
    const UTF8: u32 = 0x0800_0100;

    #[repr(C)]
    struct CFRange {
        location: isize,
        length: isize,
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFStringCreateWithBytes(
            allocator: *const c_void,
            bytes: *const u8,
            length: isize,
            encoding: u32,
            is_external_representation: u8,
        ) -> CFStringRef;
        fn CFStringGetLength(value: CFStringRef) -> isize;
        fn CFStringGetMaximumSizeForEncoding(length: isize, encoding: u32) -> isize;
        fn CFStringGetCString(value: CFStringRef, buffer: *mut c_char, size: isize, encoding: u32) -> u8;
        fn CFRelease(value: *const c_void);
    }

    #[link(name = "CoreServices", kind = "framework")]
    unsafe extern "C" {
        fn DCSCopyTextDefinition(
            dictionary: *const c_void,
            text: CFStringRef,
            range: CFRange,
        ) -> CFStringRef;
    }

    pub fn lookup(word: &str) -> Option<String> {
        if word.trim().is_empty() {
            return None;
        }
        unsafe {
            let query = CFStringCreateWithBytes(
                std::ptr::null(),
                word.as_ptr(),
                word.len() as isize,
                UTF8,
                0,
            );
            if query.is_null() {
                return None;
            }
            let definition = DCSCopyTextDefinition(
                std::ptr::null(),
                query,
                CFRange { location: 0, length: word.encode_utf16().count() as isize },
            );
            CFRelease(query);
            if definition.is_null() {
                return None;
            }
            let capacity = CFStringGetMaximumSizeForEncoding(CFStringGetLength(definition), UTF8) + 1;
            let mut buffer = vec![0_u8; capacity.max(1) as usize];
            let copied = CFStringGetCString(
                definition,
                buffer.as_mut_ptr().cast(),
                capacity,
                UTF8,
            );
            CFRelease(definition);
            if copied == 0 {
                return None;
            }
            CStr::from_ptr(buffer.as_ptr().cast()).to_str().ok().map(str::to_owned)
        }
    }
}

#[tauri::command]
fn lookup_system_dictionary(word: String) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        return system_dictionary::lookup(&word);
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = word;
        None
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build());

    // YouTube requires desktop embeds to identify themselves with an HTTP(S)
    // Referer. Packaged Tauri apps normally use `tauri://localhost`, which
    // YouTube rejects with player error 153. In production we serve the same
    // bundled assets on the stable HTTP origin used by Vite in development.
    #[cfg(not(dev))]
    let builder = builder.plugin(
        tauri_plugin_localhost::Builder::new(1420)
            .host("127.0.0.1")
            .build(),
    );

    builder
        .invoke_handler(tauri::generate_handler![lookup_system_dictionary])
        .setup(|_app| {
            #[cfg(not(dev))]
            {
                let url = "http://localhost:1420".parse()?;
                if let Some(window) = _app.get_webview_window("main") {
                    window.navigate(url)?;
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
