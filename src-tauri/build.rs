fn main() {
    tauri_build::try_build(tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(&["bridge_request"])))
        .expect("Unable to build Orderly");
}
