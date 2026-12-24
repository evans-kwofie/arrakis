use tauri::ipc::Origin;

const NATIVE_COMMANDS: &[&str] = &[
    "external_audio_activity", "spotify_status", "spotify_connect", "spotify_cancel", "spotify_disconnect",
    "spotify_access_token", "spotify_playlists", "spotify_play",
    "plugin:opener|open_url",
    "plugin:app|version",
    "plugin:updater|check",
    "plugin:updater|download_and_install",
    "plugin:process|restart",
    "plugin:dialog|open",
    "lookup_system_dictionary",
    "export_writing_document",
    "writing_projects_path",
    "set_writing_projects_path",
    "list_writing_projects",
    "save_writing_project",
    "save_writing_section",
    "delete_writing_section",
    "delete_writing_project",
    "import_writing_assets",
    "import_writing_fonts",
    "read_writing_asset",
    "load_writing_project",
];

#[test]
fn packaged_origin_can_use_native_commands() {
    let mut context: tauri::Context<tauri::Wry> = super::app_context();
    let authority = context.runtime_authority_mut();
    // Packaged builds navigate to the HTTP server. Unlike devUrl, Tauri treats
    // that address as a remote origin, even though the server is on this Mac/PC.
    let packaged = Origin::Remote { url: "http://localhost:1420/".parse().unwrap() };
    for command in NATIVE_COMMANDS {
        assert!(authority.resolve_access(command, "main", "main", &packaged).is_some(),
            "packaged app cannot invoke {command}");
        assert!(authority.resolve_access(command, "main", "main", &Origin::Local).is_some(),
            "development app cannot invoke {command}");
    }
}

#[test]
fn other_origins_and_windows_cannot_use_native_commands() {
    let mut context: tauri::Context<tauri::Wry> = super::app_context();
    let authority = context.runtime_authority_mut();
    for url in ["http://localhost:1421/", "https://localhost:1420/", "https://example.com/", "https://www.youtube.com/", "https://open.spotify.com/", "https://accounts.spotify.com/", "https://sdk.scdn.co/", "https://sdk.scdn.co/embedded/index.html"] {
        let origin = Origin::Remote { url: url.parse().unwrap() };
        for command in NATIVE_COMMANDS {
            assert!(authority.resolve_access(command, "main", "main", &origin).is_none(),
                "unexpected permission for {command} at {url}");
        }
    }
    let packaged = Origin::Remote { url: "http://localhost:1420/".parse().unwrap() };
    for command in NATIVE_COMMANDS {
        assert!(authority.resolve_access(command, "other", "other", &packaged).is_none());
    }
}
