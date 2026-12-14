use tauri::{menu::{CheckMenuItem, Menu, Submenu}, webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder, Url};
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


fn read_floating(path: &std::path::Path) -> bool {
    std::fs::read_to_string(path).map(|s| s.trim() == "true").unwrap_or(false)
}

fn write_floating(path: &std::path::Path, floating: bool) -> std::io::Result<()> {
    if let Some(parent) = path.parent() { std::fs::create_dir_all(parent)?; }
    std::fs::write(path, if floating { "true" } else { "false" })
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let preference = app.path().app_config_dir()?.join("always-on-top");
            let floating = read_floating(&preference);
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(HOME.parse()?))
                .title("Orderly")
                .title_bar_style(tauri::TitleBarStyle::Transparent)
                .hidden_title(true)
                .theme(Some(tauri::Theme::Dark))
                .inner_size(378.0, 760.0)
                .min_inner_size(220.0, 280.0)
                .resizable(true)
                .always_on_top(floating)
                .initialization_script(include_str!("compact.js"))
                .on_navigation(|url| {
                    if is_board(url) { true } else { open_notion(url); false }
                })
                .on_new_window(|url, _features| {
                    open_notion(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            let toggle = CheckMenuItem::with_id(app, "always-on-top", "Always on Top", true, floating, None::<&str>)?;
            let options = Submenu::with_items(app, "Orderly Window", true, &[&toggle])?;
            let menu = Menu::default(app.handle())?;
            menu.append(&options)?;
            app.set_menu(menu)?;
            app.on_menu_event(move |_app, event| {
                if event.id().as_ref() != "always-on-top" { return; }
                let current = match window.is_always_on_top() {
                    Ok(value) => value,
                    Err(error) => { eprintln!("Unable to read window level: {error}"); return; }
                };
                let next = !current;
                if let Err(error) = window.set_always_on_top(next) {
                    let _ = toggle.set_checked(current);
                    eprintln!("Unable to change window level: {error}");
                    return;
                }
                if let Err(error) = toggle.set_checked(next) { eprintln!("Unable to update menu: {error}"); }
                if let Err(error) = write_floating(&preference, next) { eprintln!("Unable to save window preference: {error}"); }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Unable to start Orderly");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn board_navigation_is_restricted() {
        assert!(is_board(&Url::parse(HOME).unwrap()));
        for url in ["http://c15c.github.io/orderly/", "https://c15c.github.io/other/", "https://other.example/orderly/"] {
            assert!(!is_board(&Url::parse(url).unwrap()));
        }
    }
    #[test]
    fn floating_preference_defaults_off_and_persists() {
        let path = std::env::temp_dir().join(format!("orderly-window-test-{}", std::process::id())).join("always-on-top");
        let _ = std::fs::remove_file(&path);
        assert!(!read_floating(&path));
        write_floating(&path, true).unwrap();
        assert!(read_floating(&path));
        write_floating(&path, false).unwrap();
        assert!(!read_floating(&path));
        let _ = std::fs::remove_file(&path);
    }
}
