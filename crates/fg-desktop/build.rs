fn main() {
    // The window's page comes from the app's own loopback server, which Tauri treats as remote:
    // naming the command here lets capabilities/default.json allow it for that page.
    let manifest = tauri_build::AppManifest::new().commands(&["set_app_icon", "take_opened"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("couldn't prepare the app");
}
