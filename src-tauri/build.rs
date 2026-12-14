fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/urlsession.m");
        cc::Build::new().file("src/urlsession.m")
            .flag("-fobjc-arc").flag("-fblocks").compile("orderly_urlsession");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rustc-link-lib=objc");
    }
    tauri_build::try_build(tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(&["bridge_request"])))
        .expect("Unable to build Orderly");
}
