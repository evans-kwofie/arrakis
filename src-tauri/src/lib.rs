#[cfg(not(dev))]
use tauri::Manager;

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
