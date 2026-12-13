#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Map, Value};
use std::{
    fs,
    fs::OpenOptions,
    io::Write,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

const MAX_LOCAL_VALUE_BYTES: usize = 150_000;
const MAX_LOCAL_STORAGE_FILE_BYTES: usize = 1_000_000;

fn safe_component(value: &str, max_len: usize) -> bool {
    !value.is_empty()
        && value.len() <= max_len
        && value != "."
        && value != ".."
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
}

fn app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|_| "KSI could not resolve its private application data directory.".to_string())?;
    fs::create_dir_all(&path)
        .map_err(|_| "KSI could not initialize its private application data directory.".to_string())?;
    Ok(path)
}

fn atomic_write(path: &PathBuf, contents: &[u8]) -> Result<(), String> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temp = path.with_extension(format!("{}.{}.tmp", std::process::id(), stamp));
    let mut temp_file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)
        .map_err(|_| "KSI could not create a safe local data file.".to_string())?;
    temp_file.write_all(contents)
        .map_err(|_| "KSI could not write local application data.".to_string())?;
    temp_file.sync_all()
        .map_err(|_| "KSI could not synchronize local application data.".to_string())?;
    drop(temp_file);
    if path.exists() {
        let file_name = path.file_name().and_then(|name| name.to_str()).unwrap_or("local-data");
        let backup = path.with_file_name(format!(".ksi-backup-{}-{}-{}", file_name, std::process::id(), stamp));
        fs::rename(path, &backup)
            .map_err(|_| "KSI could not prepare a safe local data update.".to_string())?;
        if fs::rename(&temp, path).is_err() {
            let _ = fs::rename(&backup, path);
            let _ = fs::remove_file(&temp);
            return Err("KSI could not finalize local application data.".to_string());
        }
        let _ = fs::remove_file(backup);
        Ok(())
    } else {
        fs::rename(&temp, path)
            .map_err(|_| "KSI could not finalize local application data.".to_string())
    }
}

#[tauri::command]
fn ksi_host_command(
    app: AppHandle,
    method: String,
    args: Value,
) -> Result<Value, String> {
    match method.as_str() {
        "device.info" => Ok(json!({
            "platform": "windows",
            "model": "Desktop",
            "operatingSystem": "Windows",
            "osVersion": std::env::var("OS").unwrap_or_else(|_| "unknown".to_string()),
            "manufacturer": "unknown",
            "isVirtual": false
        })),
        "storage.set" => {
            let key = args.get("key").and_then(Value::as_str)
                .ok_or_else(|| "KSI storage key is invalid.".to_string())?;
            let value = args.get("value").and_then(Value::as_str)
                .ok_or_else(|| "KSI storage value is invalid.".to_string())?;
            if !safe_component(key, 120) || value.len() > MAX_LOCAL_VALUE_BYTES {
                return Err("KSI local storage request exceeds its safety limits.".to_string());
            }
            let directory = app_data_dir(&app)?.join("ksi-core");
            fs::create_dir_all(&directory)
                .map_err(|_| "KSI could not initialize local storage.".to_string())?;
            let path = directory.join("values.json");
            let mut values: Map<String, Value> = if path.exists() {
                let metadata = fs::metadata(&path)
                    .map_err(|_| "KSI could not inspect local storage.".to_string())?;
                if metadata.len() as usize > MAX_LOCAL_STORAGE_FILE_BYTES {
                    return Err("KSI local storage exceeds its safety limit.".to_string());
                }
                let bytes = fs::read(&path)
                    .map_err(|_| "KSI could not read local storage.".to_string())?;
                serde_json::from_slice::<Value>(&bytes)
                    .map_err(|_| "KSI local storage data is invalid.".to_string())?
                    .as_object()
                    .cloned()
                    .ok_or_else(|| "KSI local storage data has an invalid format.".to_string())?
            } else {
                Map::new()
            };
            values.insert(key.to_string(), Value::String(value.to_string()));
            let bytes = serde_json::to_vec(&Value::Object(values))
                .map_err(|_| "KSI could not serialize local storage.".to_string())?;
            if bytes.len() > MAX_LOCAL_STORAGE_FILE_BYTES {
                return Err("KSI local storage exceeds its safety limit.".to_string());
            }
            atomic_write(&path, &bytes)?;
            Ok(json!({}))
        }
        "storage.get" => {
            let key = args.get("key").and_then(Value::as_str)
                .ok_or_else(|| "KSI storage key is invalid.".to_string())?;
            if !safe_component(key, 120) {
                return Err("KSI storage key is invalid.".to_string());
            }
            let path = app_data_dir(&app)?.join("ksi-core").join("values.json");
            if !path.exists() {
                return Ok(json!({ "value": null }));
            }
            let metadata = fs::metadata(&path)
                .map_err(|_| "KSI could not inspect local storage.".to_string())?;
            if metadata.len() as usize > MAX_LOCAL_STORAGE_FILE_BYTES {
                return Err("KSI local storage exceeds its safety limit.".to_string());
            }
            let bytes = fs::read(&path)
                .map_err(|_| "KSI could not read local storage.".to_string())?;
            let values = serde_json::from_slice::<Value>(&bytes)
                .map_err(|_| "KSI local storage data is invalid.".to_string())?;
            Ok(json!({ "value": values.get(key).and_then(Value::as_str) }))
        }
        "file.write" => {
            let name = args.get("name").and_then(Value::as_str)
                .ok_or_else(|| "KSI file name is invalid.".to_string())?;
            let data = args.get("data").and_then(Value::as_str)
                .ok_or_else(|| "KSI file content is invalid.".to_string())?;
            if !safe_component(name, 100) || data.len() > MAX_LOCAL_VALUE_BYTES {
                return Err("KSI local file request exceeds its safety limits.".to_string());
            }
            let directory = app_data_dir(&app)?.join("ksi-files");
            fs::create_dir_all(&directory)
                .map_err(|_| "KSI could not initialize its local file directory.".to_string())?;
            let path = directory.join(name);
            atomic_write(&path, data.as_bytes())?;
            Ok(json!({ "uri": path.to_string_lossy().to_string() }))
        }
        "file.read" => {
            let name = args.get("name").and_then(Value::as_str)
                .ok_or_else(|| "KSI file name is invalid.".to_string())?;
            if !safe_component(name, 100) {
                return Err("KSI file name is invalid.".to_string());
            }
            let path = app_data_dir(&app)?.join("ksi-files").join(name);
            let metadata = fs::metadata(&path)
                .map_err(|_| "KSI local file was not found.".to_string())?;
            if metadata.len() as usize > MAX_LOCAL_VALUE_BYTES {
                return Err("KSI local file exceeds its safety limit.".to_string());
            }
            let data = fs::read_to_string(&path)
                .map_err(|_| "KSI local file is not valid UTF-8.".to_string())?;
            Ok(json!({ "data": data }))
        }
        _ => Err("KSI native host method is not allowed.".to_string()),
    }
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![ksi_host_command])
        .run(tauri::generate_context!())
        .expect("KSI desktop runtime failed to start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_component_rejects_traversal_and_path_separators() {
        assert!(safe_component("snapshot.v1", 120));
        assert!(safe_component("ksi-file_01.json", 100));
        assert!(!safe_component("../secrets", 120));
        assert!(!safe_component("folder/file", 100));
        assert!(!safe_component("..", 120));
        assert!(!safe_component("", 120));
        assert!(!safe_component("bad\\nkey", 120));
    }

    #[test]
    fn atomic_write_replaces_existing_windows_files() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let directory = std::env::temp_dir().join(format!("ksi-host-test-{}-{}", std::process::id(), stamp));
        fs::create_dir_all(&directory).expect("test directory should be created");
        let path = directory.join("values.json");
        fs::write(&path, b"old").expect("initial file should be written");
        atomic_write(&path, b"new").expect("existing file should be replaced");
        assert_eq!(fs::read(&path).expect("updated file should be readable"), b"new");
        fs::remove_dir_all(&directory).expect("test directory should be removed");
    }
}
