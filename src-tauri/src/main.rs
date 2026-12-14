use tauri::{webview::NewWindowResponse, WebviewUrl, WebviewWindowBuilder, Url};
const HOME: &str = "https://c15c.github.io/orderly/";

fn is_board(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str() == Some("c15c.github.io")
        && url.port().is_none() && matches!(url.path(), "/orderly/" | "/orderly/index.html" | "/orderly")
}
fn open_notion(url: &Url) {
    if url.scheme() != "https" || url.port().is_some() { return; }
    let host = url.host_str().unwrap_or("");
    if host == "notion.so" || host == "notion.com" || host.ends_with(".notion.so") || host.ends_with(".notion.com") {
        let _ = std::process::Command::new("/usr/bin/open").arg(url.as_str()).spawn();
    }
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(HOME.parse()?))
                .title("Orderly")
                .title_bar_style(tauri::TitleBarStyle::Transparent)
                .hidden_title(true)
                .theme(Some(tauri::Theme::Dark))
                .inner_size(340.0, 760.0)
                .min_inner_size(220.0, 280.0)
                .resizable(true)
                .initialization_script(include_str!("compact.js"))
                .on_navigation(|url| {
                    if is_board(url) { true } else { open_notion(url); false }
                })
                .on_new_window(|url, _features| {
                    open_notion(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Unable to start Orderly");
}
