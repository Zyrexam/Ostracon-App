use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(serde::Serialize)]
struct DirEntry {
    name: String,
    path: String,
    is_dir: bool,
}

#[derive(Default)]
struct WindowRegistry {
    paths: Mutex<HashMap<String, String>>,
    counter: Mutex<u64>,
}

/// Paths the user has opened or dropped. Every file command checks against
/// this list, so the webview can never touch anything the user did not choose.
#[derive(Default)]
struct AllowedPaths(Mutex<Vec<PathBuf>>);

fn canonical_target(path: &Path) -> Option<PathBuf> {
    if let Ok(canonical) = fs::canonicalize(path) {
        return Some(canonical);
    }
    // A file or folder that does not exist yet is judged by its parent.
    Some(fs::canonicalize(path.parent()?).ok()?.join(path.file_name()?))
}

fn allowed_by(roots: &[PathBuf], path: &Path) -> bool {
    canonical_target(path).is_some_and(|target| roots.iter().any(|root| target.starts_with(root)))
}

fn is_allowed(app: &tauri::AppHandle, path: &str) -> bool {
    let state = app.state::<AllowedPaths>();
    let roots = state.0.lock().unwrap();
    allowed_by(&roots, Path::new(path))
}

fn ensure_allowed(app: &tauri::AppHandle, path: &str) -> Result<(), String> {
    if is_allowed(app, path) {
        Ok(())
    } else {
        Err("This path is not allowed".into())
    }
}

fn allow_path(app: &tauri::AppHandle, path: &Path) {
    let Some(target) = canonical_target(path) else { return };
    let state = app.state::<AllowedPaths>();
    let mut roots = state.0.lock().unwrap();
    if roots.contains(&target) {
        return;
    }
    roots.push(target);
    let snapshot: Vec<String> = roots.iter().map(|root| root.to_string_lossy().into_owned()).collect();
    drop(roots);
    persist_allowed(app, &snapshot);
}

fn persist_allowed(app: &tauri::AppHandle, paths: &[String]) {
    let Ok(dir) = app.path().app_data_dir() else { return };
    let _ = fs::create_dir_all(&dir);
    if let Ok(json) = serde_json::to_string(paths) {
        let _ = fs::write(dir.join("allowed-paths.json"), json);
    }
}

fn load_allowed(app: &tauri::AppHandle) {
    let Ok(dir) = app.path().app_data_dir() else { return };
    let Ok(text) = fs::read_to_string(dir.join("allowed-paths.json")) else { return };
    let Ok(paths) = serde_json::from_str::<Vec<String>>(&text) else { return };
    let state = app.state::<AllowedPaths>();
    let mut roots = state.0.lock().unwrap();
    for path in paths {
        let root = PathBuf::from(path);
        if !roots.contains(&root) {
            roots.push(root);
        }
    }
}

fn image_readable(roots: &[PathBuf], doc: &Path, image: &Path) -> bool {
    if allowed_by(roots, image) {
        return true;
    }
    // Images beside the document are part of what the user opened.
    match (canonical_target(doc), canonical_target(image)) {
        (Some(doc), Some(image)) => doc.parent().is_some_and(|dir| image.starts_with(dir)),
        _ => false,
    }
}

fn is_supported_file(name: &str) -> bool {
    let ext = name.rsplit('.').next().unwrap_or("").to_lowercase();
    matches!(ext.as_str(), "md" | "markdown" | "mdx" | "txt")
}

fn is_skipped(name: &str) -> bool {
    name.starts_with('.') || matches!(name, "node_modules" | "target" | "dist")
}

#[tauri::command]
fn read_file(app: tauri::AppHandle, path: String) -> Result<String, String> {
    ensure_allowed(&app, &path)?;
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

fn write_file_inner(path: &str, contents: &str) -> Result<(), String> {
    // Write to a sibling temp file and rename, so a crash mid-save can't
    // truncate the original document.
    let target = PathBuf::from(path);
    let name = target.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let tmp = target.with_file_name(format!(".{}.tmp", name));
    fs::write(&tmp, contents).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

#[tauri::command]
fn write_file(app: tauri::AppHandle, path: String, contents: String) -> Result<(), String> {
    ensure_allowed(&app, &path)?;
    write_file_inner(&path, &contents)
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        out.push(TABLE[(n >> 18) as usize & 63] as char);
        out.push(TABLE[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { TABLE[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[n as usize & 63] as char } else { '=' });
    }
    out
}

#[tauri::command]
fn read_image_data_url(app: tauri::AppHandle, path: String, doc: String) -> Result<String, String> {
    ensure_allowed(&app, &doc)?;
    let readable = {
        let state = app.state::<AllowedPaths>();
        let roots = state.0.lock().unwrap();
        image_readable(&roots, Path::new(&doc), Path::new(&path))
    };
    if !readable {
        return Err("This image is outside the document's folder".into());
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    let ext = Path::new(&path).extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "avif" => "image/avif",
        _ => "application/octet-stream",
    };
    Ok(format!("data:{};base64,{}", mime, base64_encode(&bytes)))
}

#[tauri::command]
fn list_dir(app: tauri::AppHandle, path: String) -> Result<Vec<DirEntry>, String> {
    ensure_allowed(&app, &path)?;
    let mut entries: Vec<DirEntry> = fs::read_dir(&path)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            if is_skipped(&name) {
                return None;
            }
            let is_dir = entry.path().is_dir();
            if !is_dir && !is_supported_file(&name) {
                return None;
            }
            Some(DirEntry {
                name,
                path: entry.path().to_string_lossy().to_string(),
                is_dir,
            })
        })
        .collect();
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

fn walk_files_blocking(root: &str) -> Vec<DirEntry> {
    let mut files = Vec::new();
    let mut visited = HashSet::new();
    let mut stack = vec![Path::new(root).to_path_buf()];
    while let Some(dir) = stack.pop() {
        // Canonical paths identify a directory through symlinks and junctions,
        // so a cycle is walked once instead of forever.
        let canonical = match fs::canonicalize(&dir) {
            Ok(canonical) => canonical,
            Err(_) => continue,
        };
        if !visited.insert(canonical) {
            continue;
        }
        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(_) => continue,
        };
        for entry in entries.filter_map(|e| e.ok()) {
            let name = entry.file_name().to_string_lossy().to_string();
            if is_skipped(&name) {
                continue;
            }
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else if is_supported_file(&name) {
                files.push(DirEntry {
                    name,
                    path: path.to_string_lossy().to_string(),
                    is_dir: false,
                });
            }
        }
    }
    files.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    files
}

#[tauri::command]
async fn walk_files(app: tauri::AppHandle, root: String) -> Result<Vec<DirEntry>, String> {
    ensure_allowed(&app, &root)?;
    // Off the main thread: a big workspace must not freeze the window.
    tauri::async_runtime::spawn_blocking(move || walk_files_blocking(&root))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_file(app: tauri::AppHandle, path: String) -> Result<(), String> {
    ensure_allowed(&app, &path)?;
    if Path::new(&path).exists() {
        return Err("Something with that name already exists".into());
    }
    fs::write(&path, "").map_err(|e| e.to_string())
}

#[tauri::command]
fn create_dir(app: tauri::AppHandle, path: String) -> Result<(), String> {
    ensure_allowed(&app, &path)?;
    fs::create_dir_all(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn rename_path(app: tauri::AppHandle, from: String, to: String) -> Result<(), String> {
    ensure_allowed(&app, &from)?;
    ensure_allowed(&app, &to)?;
    if Path::new(&to).exists() {
        return Err("Something with that name already exists".into());
    }
    fs::rename(&from, &to).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_path(app: tauri::AppHandle, path: String) -> Result<(), String> {
    ensure_allowed(&app, &path)?;
    let target = Path::new(&path);
    if target.is_dir() {
        fs::remove_dir_all(target)
    } else {
        fs::remove_file(target)
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn file_mtime(app: tauri::AppHandle, path: String) -> Option<u64> {
    if !is_allowed(&app, &path) {
        return None;
    }
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_millis() as u64)
}

fn encode_path(path: &str) -> String {
    let mut out = String::new();
    for byte in path.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' | b':' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{:02X}", byte)),
        }
    }
    out
}

#[tauri::command]
fn open_document_window(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    ensure_allowed(&app, &path)?;

    let registry = app.state::<WindowRegistry>();
    {
        let paths = registry.paths.lock().unwrap();
        if let Some(label) = paths.get(&path) {
            if let Some(window) = app.get_webview_window(label) {
                let _ = window.set_focus();
                return Ok(());
            }
        }
    }

    let label = {
        let mut counter = registry.counter.lock().unwrap();
        *counter += 1;
        format!("doc-{}", *counter)
    };

    let builder = WebviewWindowBuilder::new(
        &app,
        &label,
        WebviewUrl::App(format!("index.html?file={}", encode_path(&path)).into()),
    )
    .title("Ostracon")
    .inner_size(1000.0, 720.0)
    .min_inner_size(640.0, 480.0);

    // macOS keeps its traffic lights over the app's own titlebar; the other
    // platforms draw the custom window controls.
    #[cfg(target_os = "macos")]
    let builder = builder
        .decorations(true)
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    #[cfg(not(target_os = "macos"))]
    let builder = builder.decorations(false);

    builder.build().map_err(|e| e.to_string())?;

    registry.paths.lock().unwrap().insert(path, label);
    Ok(())
}

// The native pickers run in Rust so the picked path is registered as allowed
// before the webview ever sees it.

#[tauri::command]
async fn pick_open_file(window: tauri::Window) -> Option<String> {
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("Markdown", &["md", "markdown", "mdx", "txt"])
        .blocking_pick_file()?;
    let path = picked.into_path().ok()?;
    allow_path(window.app_handle(), &path);
    Some(path.to_string_lossy().into_owned())
}

#[tauri::command]
async fn pick_open_folder(window: tauri::Window) -> Option<String> {
    let picked = window.dialog().file().set_parent(&window).blocking_pick_folder()?;
    let path = picked.into_path().ok()?;
    allow_path(window.app_handle(), &path);
    Some(path.to_string_lossy().into_owned())
}

#[tauri::command]
async fn pick_save_file(
    window: tauri::Window,
    default_path: String,
    filter_name: String,
    extensions: Vec<String>,
) -> Option<String> {
    let default = Path::new(&default_path);
    let mut builder = window.dialog().file().set_parent(&window);
    if let Some(dir) = default.parent().filter(|dir| !dir.as_os_str().is_empty()) {
        builder = builder.set_directory(dir);
    }
    if let Some(name) = default.file_name() {
        builder = builder.set_file_name(name.to_string_lossy().into_owned());
    }
    let extensions: Vec<&str> = extensions.iter().map(String::as_str).collect();
    let picked = builder.add_filter(filter_name, &extensions).blocking_save_file()?;
    let path = picked.into_path().ok()?;
    allow_path(window.app_handle(), &path);
    Some(path.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(WindowRegistry::default())
        .manage(AllowedPaths::default())
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            read_image_data_url,
            list_dir,
            walk_files,
            create_file,
            create_dir,
            rename_path,
            delete_path,
            file_mtime,
            open_document_window,
            pick_open_file,
            pick_open_folder,
            pick_save_file
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let registry = window.app_handle().state::<WindowRegistry>();
                registry
                    .paths
                    .lock()
                    .unwrap()
                    .retain(|_, label| label != window.label());
            }
        })
        .setup(|app| {
            load_allowed(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app, event| match event {
        tauri::RunEvent::WindowEvent {
            event: tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }),
            ..
        }
        | tauri::RunEvent::WebviewEvent {
            event: tauri::WebviewEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }),
            ..
        } => {
            for path in paths {
                allow_path(app, &path);
            }
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ostracon-test-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn encodes_base64_padding_cases() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foob"), "Zm9vYg==");
        assert_eq!(base64_encode(b"fooba"), "Zm9vYmE=");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn encode_path_escapes_only_what_a_url_cannot_carry() {
        assert_eq!(encode_path("C:\\docs\\my note.md"), "C:%5Cdocs%5Cmy%20note.md");
        assert_eq!(encode_path("/home/me/na\u{ef}ve.md"), "/home/me/na%C3%AFve.md");
        assert_eq!(encode_path("a-b_c.d~e/f:g"), "a-b_c.d~e/f:g");
    }

    #[test]
    fn walk_files_keeps_supported_files_and_skips_noise() {
        let root = temp_dir("walk");
        fs::create_dir_all(root.join("notes").join("deep")).unwrap();
        fs::create_dir_all(root.join("node_modules").join("pkg")).unwrap();
        fs::create_dir_all(root.join(".hidden")).unwrap();
        fs::write(root.join("a.md"), "# a").unwrap();
        fs::write(root.join("notes").join("b.markdown"), "# b").unwrap();
        fs::write(root.join("notes").join("deep").join("c.txt"), "c").unwrap();
        fs::write(root.join("notes").join("deep").join("skip.png"), "p").unwrap();
        fs::write(root.join("node_modules").join("pkg").join("d.md"), "d").unwrap();
        fs::write(root.join(".hidden").join("e.md"), "e").unwrap();

        let files = walk_files_blocking(root.to_str().unwrap());
        let names: Vec<&str> = files.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, ["a.md", "b.markdown", "c.txt"]);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn walk_files_survives_a_symlink_cycle() {
        let root = temp_dir("cycle");
        let sub = root.join("sub");
        fs::create_dir_all(&sub).unwrap();
        fs::write(sub.join("note.md"), "x").unwrap();
        let link = sub.join("loop");
        #[cfg(unix)]
        let linked = std::os::unix::fs::symlink(&root, &link).is_ok();
        #[cfg(windows)]
        let linked = std::os::windows::fs::symlink_dir(&root, &link).is_ok();
        if linked {
            let files = walk_files_blocking(root.to_str().unwrap());
            assert_eq!(files.len(), 1);
        } else {
            eprintln!("skipped cycle check: no privilege to create a symlink");
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn allowed_paths_only_cover_what_was_opened() {
        let root = temp_dir("allow");
        let notes = root.join("notes");
        fs::create_dir_all(&notes).unwrap();
        let inside = notes.join("a.md");
        fs::write(&inside, "a").unwrap();
        let outside = root.join("outside.txt");
        fs::write(&outside, "o").unwrap();
        let roots = vec![fs::canonicalize(&notes).unwrap()];

        assert!(allowed_by(&roots, &inside));
        assert!(!allowed_by(&roots, &outside));
        assert!(!allowed_by(&roots, &notes.join("..").join("outside.txt")));
        // A file that does not exist yet is judged by its parent.
        assert!(allowed_by(&roots, &notes.join("new.md")));
        assert!(!allowed_by(&roots, &root.join("elsewhere").join("new.md")));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn images_are_readable_next_to_the_document_or_in_allowed_folders() {
        let root = temp_dir("images");
        let docs = root.join("docs");
        fs::create_dir_all(docs.join("pics")).unwrap();
        let doc = docs.join("note.md");
        fs::write(&doc, "# n").unwrap();
        fs::write(docs.join("next.png"), "x").unwrap();
        fs::write(docs.join("pics").join("deep.png"), "x").unwrap();
        fs::write(root.join("outside.png"), "x").unwrap();

        let no_roots: Vec<PathBuf> = vec![];
        assert!(image_readable(&no_roots, &doc, &docs.join("next.png")));
        assert!(image_readable(&no_roots, &doc, &docs.join("pics").join("deep.png")));
        assert!(!image_readable(&no_roots, &doc, &root.join("outside.png")));
        assert!(!image_readable(&no_roots, &doc, &docs.join("..").join("outside.png")));

        // An opened workspace root also allows images elsewhere in it.
        let roots = vec![fs::canonicalize(&root).unwrap()];
        assert!(image_readable(&roots, &doc, &root.join("outside.png")));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn write_file_replaces_contents_without_leaving_a_temp_file() {
        let root = temp_dir("write");
        let path = root.join("note.md");
        fs::write(&path, "old").unwrap();

        write_file_inner(&path.to_string_lossy(), "new").unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "new");
        assert!(!root.join(".note.md.tmp").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn write_file_fails_cleanly_when_the_folder_is_missing() {
        let root = temp_dir("write-missing");
        let path = root.join("missing").join("note.md");

        assert!(write_file_inner(&path.to_string_lossy(), "new").is_err());
        assert!(!path.exists());

        let _ = fs::remove_dir_all(&root);
    }
}
