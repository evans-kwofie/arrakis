use tauri::Manager;
use tauri_plugin_opener::OpenerExt;
mod radio_links;
mod spotify;
mod audio_focus;
#[cfg(test)]
mod permissions_tests;
#[cfg(test)]
mod writing_projects_tests;
use serde_json::{json, Value};
use std::{collections::HashSet, fs, path::{Path, PathBuf}, time::{SystemTime, UNIX_EPOCH}};
use tauri::AppHandle;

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

fn safe_writing_id(value: &str) -> bool {
    !value.is_empty() && value.len() <= 80 && value.chars().all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
}

fn safe_asset_file_name(value: &str) -> bool {
    !value.is_empty() && value.len() <= 120 && !value.contains(['/', '\\'])
        && value.chars().all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.'))
}

fn image_media_type(extension: &str) -> Option<&'static str> {
    match extension.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        _ => None,
    }
}

fn font_media_type(extension: &str) -> Option<&'static str> {
    match extension.to_ascii_lowercase().as_str() {
        "ttf" => Some("font/ttf"),
        "otf" => Some("font/otf"),
        "woff" => Some("font/woff"),
        "woff2" => Some("font/woff2"),
        _ => None,
    }
}

fn writing_location_file(app: &AppHandle) -> Result<PathBuf, String> {
    let config = app.path().app_config_dir().map_err(|error| error.to_string())?;
    fs::create_dir_all(&config).map_err(|error| error.to_string())?;
    Ok(config.join("writing-location.json"))
}

fn writing_root(app: &AppHandle) -> Result<PathBuf, String> {
    let configured = fs::read_to_string(writing_location_file(app)?)
        .ok()
        .and_then(|contents| serde_json::from_str::<Value>(&contents).ok())
        .and_then(|settings| settings.get("path").and_then(Value::as_str).map(PathBuf::from));
    let root = configured.unwrap_or(app.path().app_data_dir().map_err(|error| error.to_string())?.join("writing-projects"));
    fs::create_dir_all(&root).map_err(|error| error.to_string())?;
    Ok(root)
}

fn atomic_json_write(path: &Path, value: &Value) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| "Invalid project path".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    let temporary = path.with_extension("tmp");
    let backup = path.with_extension("bak");
    fs::write(&temporary, bytes).map_err(|error| error.to_string())?;
    if path.exists() {
        let _ = fs::remove_file(&backup);
        fs::rename(path, &backup).map_err(|error| error.to_string())?;
    }
    if let Err(error) = fs::rename(&temporary, path) {
        if backup.exists() {
            let _ = fs::rename(&backup, path);
        }
        return Err(error.to_string());
    }
    let _ = fs::remove_file(backup);
    Ok(())
}

fn read_json_with_recovery(path: &Path) -> Result<Value, String> {
    let backup = path.with_extension("bak");
    let temporary = path.with_extension("tmp");
    for candidate in [path, backup.as_path(), temporary.as_path()] {
        if let Ok(contents) = fs::read_to_string(candidate) {
            if let Ok(value) = serde_json::from_str::<Value>(&contents) {
                return Ok(value);
            }
        }
    }
    Err(format!("Could not read {} or its recovery copies", path.display()))
}

#[tauri::command]
fn writing_projects_path(app: AppHandle) -> Result<String, String> {
    Ok(writing_root(&app)?.to_string_lossy().into_owned())
}

#[tauri::command]
fn set_writing_projects_path(app: AppHandle, path: String) -> Result<String, String> {
    let root = PathBuf::from(path);
    if !root.is_absolute() { return Err("Choose an absolute folder path".to_string()); }
    fs::create_dir_all(&root).map_err(|error| error.to_string())?;
    let settings = json!({ "path": root.to_string_lossy() });
    atomic_json_write(&writing_location_file(&app)?, &settings)?;
    Ok(root.to_string_lossy().into_owned())
}

#[tauri::command]
fn list_writing_projects(app: AppHandle) -> Result<Vec<Value>, String> {
    let mut projects = Vec::new();
    for entry in fs::read_dir(writing_root(&app)?).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path().join("project.json");
        if !path.is_file() { continue; }
        match read_json_with_recovery(&path).ok() {
            Some(project) => projects.push(project),
            None => eprintln!("Could not read writing project at {}", path.display()),
        }
    }
    projects.sort_by(|left, right| right.get("updatedAt").and_then(Value::as_u64).cmp(&left.get("updatedAt").and_then(Value::as_u64)));
    Ok(projects)
}

#[tauri::command]
fn delete_writing_project(app: AppHandle, project_id: String) -> Result<(), String> {
    delete_writing_project_at(&writing_root(&app)?, &project_id)
}

fn delete_writing_project_at(root: &Path, project_id: &str) -> Result<(), String> {
    if !safe_writing_id(project_id) { return Err("Invalid project id".into()); }
    let folder = root.join(project_id);
    let metadata = match fs::symlink_metadata(&folder) {
        Ok(value) => value,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.to_string()),
    };
    let canonical_root = fs::canonicalize(root).map_err(|error| error.to_string())?;
    let canonical_folder = fs::canonicalize(&folder).map_err(|error| error.to_string())?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() || canonical_folder.parent() != Some(canonical_root.as_path()) {
        return Err("The project folder must be inside your project location, not a linked folder.".into());
    }
    let project = read_json_with_recovery(&folder.join("project.json"))?;
    if project.get("id").and_then(Value::as_str) != Some(project_id) {
        return Err("The project folder does not match this manuscript. Nothing was deleted.".into());
    }
    fs::remove_dir_all(folder).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_writing_project(app: AppHandle, project: Value) -> Result<(), String> {
    let id = project.get("id").and_then(Value::as_str).ok_or_else(|| "Project id is missing".to_string())?;
    if !safe_writing_id(id) { return Err("Invalid project id".to_string()); }
    let folder = writing_root(&app)?.join(id);
    fs::create_dir_all(folder.join("sections")).map_err(|error| error.to_string())?;
    fs::create_dir_all(folder.join("assets")).map_err(|error| error.to_string())?;
    fs::create_dir_all(folder.join("snapshots")).map_err(|error| error.to_string())?;
    fs::create_dir_all(folder.join("exports")).map_err(|error| error.to_string())?;
    atomic_json_write(&folder.join("project.json"), &project)
}

fn write_writing_export(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let parent = path.parent().ok_or_else(|| "Invalid export destination".to_string())?;
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|error| error.to_string())?.as_nanos();
    let temporary = parent.join(format!(".arrakis-export-{}-{stamp}.tmp", std::process::id()));
    let result = (|| -> Result<(), String> {
        let mut file = fs::OpenOptions::new().create_new(true).write(true).open(&temporary).map_err(|error| error.to_string())?;
        file.write_all(bytes).map_err(|error| error.to_string())?;
        file.sync_all().map_err(|error| error.to_string())?;
        drop(file);
        fs::rename(&temporary, &path).map_err(|error| error.to_string())?;
        Ok(())
    })();
    if result.is_err() { let _ = fs::remove_file(&temporary); }
    result
}

// Ask for the destination natively, then replace the chosen file only after all bytes are written.
#[tauri::command]
async fn export_writing_document(app: AppHandle, file_name: String, format: String, bytes: Vec<u8>) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let label = match format.as_str() {
        "docx" if bytes.starts_with(b"PK") => "Word document",
        "epub" if bytes.starts_with(b"PK") => "EPUB book",
        "pdf" if bytes.starts_with(b"%PDF-") => "PDF document",
        _ => return Err("Invalid export format or file contents".into()),
    };
    if file_name.contains('/') || file_name.contains('\\') || !file_name.ends_with(&format!(".{format}")) {
        return Err("Invalid export filename".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app.dialog().file().set_title("Export manuscript").set_file_name(&file_name).add_filter(label, &[&format]).blocking_save_file();
        let Some(selected) = selected else { return Ok(None); };
        let path = selected.into_path().map_err(|error| error.to_string())?;
        write_writing_export(&path, &bytes)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
fn save_writing_section(app: AppHandle, project_id: String, section: Value) -> Result<(), String> {
    let section_id = section.get("id").and_then(Value::as_str).ok_or_else(|| "Section id is missing".to_string())?;
    if !safe_writing_id(&project_id) || !safe_writing_id(section_id) { return Err("Invalid manuscript path".to_string()); }
    atomic_json_write(&writing_root(&app)?.join(project_id).join("sections").join(format!("{section_id}.json")), &section)
}

#[tauri::command]
fn delete_writing_section(app: AppHandle, project_id: String, section_id: String) -> Result<(), String> {
    if !safe_writing_id(&project_id) || !safe_writing_id(&section_id) { return Err("Invalid manuscript path".to_string()); }
    let canonical = writing_root(&app)?.join(project_id).join("sections").join(format!("{section_id}.json"));
    for path in [canonical.clone(), canonical.with_extension("bak"), canonical.with_extension("tmp")] {
        if path.exists() { fs::remove_file(path).map_err(|error| error.to_string())?; }
    }
    Ok(())
}

#[tauri::command]
fn import_writing_assets(app: AppHandle, project_id: String, paths: Vec<String>) -> Result<Vec<Value>, String> {
    if !safe_writing_id(&project_id) { return Err("Invalid project id".to_string()); }
    let assets_folder = writing_root(&app)?.join(&project_id).join("assets");
    fs::create_dir_all(&assets_folder).map_err(|error| error.to_string())?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|error| error.to_string())?.as_millis();
    let mut imported = Vec::new();
    for (index, raw_path) in paths.into_iter().enumerate() {
        let source = PathBuf::from(raw_path);
        if !source.is_file() { continue; }
        let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
        let Some(media_type) = image_media_type(&extension) else { continue; };
        let id = format!("asset-{now}-{index}");
        let file_name = format!("{id}.{extension}");
        fs::copy(&source, assets_folder.join(&file_name)).map_err(|error| error.to_string())?;
        let name = source.file_name().and_then(|value| value.to_str()).unwrap_or(&file_name);
        let size = source.metadata().map_err(|error| error.to_string())?.len();
        imported.push(json!({ "id": id, "name": name, "fileName": file_name, "mediaType": media_type, "size": size, "createdAt": now as u64 }));
    }
    Ok(imported)
}

#[tauri::command]
fn import_writing_fonts(app: AppHandle, project_id: String, paths: Vec<String>) -> Result<Vec<Value>, String> {
    if !safe_writing_id(&project_id) { return Err("Invalid project id".to_string()); }
    let assets_folder = writing_root(&app)?.join(&project_id).join("assets");
    fs::create_dir_all(&assets_folder).map_err(|error| error.to_string())?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|error| error.to_string())?.as_millis();
    let mut imported = Vec::new();
    for (index, raw_path) in paths.into_iter().enumerate() {
        let source = PathBuf::from(raw_path);
        if !source.is_file() { continue; }
        let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
        let Some(media_type) = font_media_type(&extension) else { continue; };
        let id = format!("font-{now}-{index}");
        let file_name = format!("{id}.{extension}");
        fs::copy(&source, assets_folder.join(&file_name)).map_err(|error| error.to_string())?;
        let original_name = source.file_stem().and_then(|value| value.to_str()).unwrap_or("Imported font");
        let size = source.metadata().map_err(|error| error.to_string())?.len();
        imported.push(json!({ "id": id, "name": original_name, "fileName": file_name, "mediaType": media_type, "size": size, "createdAt": now as u64 }));
    }
    Ok(imported)
}

#[tauri::command]
fn read_writing_asset(app: AppHandle, project_id: String, file_name: String) -> Result<Vec<u8>, String> {
    if !safe_writing_id(&project_id) || !safe_asset_file_name(&file_name) { return Err("Invalid asset path".to_string()); }
    fs::read(writing_root(&app)?.join(project_id).join("assets").join(file_name)).map_err(|error| error.to_string())
}

#[tauri::command]
fn load_writing_project(app: AppHandle, project_id: String) -> Result<Value, String> {
    if !safe_writing_id(&project_id) { return Err("Invalid project id".to_string()); }
    let folder = writing_root(&app)?.join(project_id);
    let project = read_json_with_recovery(&folder.join("project.json"))?;
    let mut sections = Vec::new();
    let sections_folder = folder.join("sections");
    if sections_folder.exists() {
        let mut section_ids = HashSet::new();
        for entry in fs::read_dir(&sections_folder).map_err(|error| error.to_string())? {
            let path = entry.map_err(|error| error.to_string())?.path();
            let extension = path.extension().and_then(|extension| extension.to_str());
            if !matches!(extension, Some("json" | "bak" | "tmp")) { continue; }
            if let Some(id) = path.file_stem().and_then(|stem| stem.to_str()) {
                section_ids.insert(id.to_string());
            }
        }
        for section_id in section_ids {
            let canonical_path = sections_folder.join(format!("{section_id}.json"));
            if let Some(section) = read_json_with_recovery(&canonical_path).ok() {
                sections.push(section);
            }
        }
    }
    Ok(json!({ "project": project, "sections": sections }))
}

fn app_context() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .manage(spotify::SpotifyState::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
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
        .invoke_handler(tauri::generate_handler![audio_focus::external_audio_activity, lookup_system_dictionary, export_writing_document, writing_projects_path, set_writing_projects_path, list_writing_projects, delete_writing_project, save_writing_project, save_writing_section, delete_writing_section, import_writing_assets, import_writing_fonts, read_writing_asset, load_writing_project, spotify::spotify_status, spotify::spotify_connect, spotify::spotify_cancel, spotify::spotify_disconnect, spotify::spotify_access_token, spotify::spotify_playlists, spotify::spotify_play])
        .setup(|_app| {
            // Build the configured main window here to handle window.open / target=_blank
            // from remote music embeds. Those frames remain outside our IPC capabilities.
            let config = &_app.config().app.windows[0];
            let handle = _app.handle().clone();
            tauri::WebviewWindowBuilder::from_config(_app, config)?
                .on_new_window(move |url, _features| {
                    if let Some(link) = radio_links::external_radio_url(&url) {
                        if let Err(error) = handle.opener().open_url(link, None::<&str>) {
                            eprintln!("Could not open music link: {error}");
                        }
                    }
                    tauri::webview::NewWindowResponse::Deny
                })
                .build()?;
            #[cfg(not(dev))]
            {
                let url = "http://localhost:1420".parse()?;
                if let Some(window) = _app.get_webview_window("main") {
                    window.navigate(url)?;
                }
            }
            Ok(())
        })
        .run(app_context())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod writing_export_tests {
    use super::*;

    #[test]
    fn replaces_export_only_with_complete_bytes_and_cleans_up_on_failure() {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let folder = std::env::temp_dir().join(format!("arrakis-export-test-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let path = folder.join("review.pdf");
        fs::write(&path, b"previous export").unwrap();
        let bytes = b"%PDF-test complete new export";
        write_writing_export(&path, bytes).unwrap();
        assert_eq!(fs::read(&path).unwrap(), bytes);
        let invalid = folder.join("directory.pdf");
        fs::create_dir(&invalid).unwrap();
        assert!(write_writing_export(&invalid, bytes).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert!(invalid.is_dir());
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 2);
        fs::remove_dir_all(&folder).unwrap();
    }
}
