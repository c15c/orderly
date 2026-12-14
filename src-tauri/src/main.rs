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

fn is_task_id(id: &str) -> bool {
    id.len() == 36 && id.bytes().enumerate().all(|(i, b)| {
        if matches!(i, 8 | 13 | 18 | 23) { b == b'-' } else { b.is_ascii_hexdigit() }
    })
}

fn is_bridge(url: &Url, method: &str) -> bool {
    let Some(host) = url.host_str() else { return false; };
    let parts: Vec<&str> = host.split('.').collect();
    if url.scheme() != "https" || url.port().is_some()
        || !url.username().is_empty() || url.password().is_some()
        || url.query().is_some() || url.fragment().is_some()
        || parts.len() != 4 || parts[0] != "orderly-bridge"
        || parts[1].is_empty() || parts[2] != "workers" || parts[3] != "dev" {
        return false;
    }
    match method {
        "GET" => url.path() == "/tasks",
        "PATCH" => url.path().strip_prefix("/tasks/").is_some_and(is_task_id),
        _ => false
    }
}

#[tauri::command]
async fn bridge_request(url: String, method: String, token: String, body: Option<String>) -> Result<(u16, String), String> {
    let url = Url::parse(&url).map_err(|_| "Invalid bridge URL".to_string())?;
    if !is_bridge(&url, &method) { return Err("Unsupported Orderly bridge request".into()); }
    if token.is_empty() || token.len() > 4096 { return Err("Invalid bridge key".into()); }
    if method == "GET" && body.is_some() { return Err("Unexpected request body".into()); }
    if method == "PATCH" && !body.as_ref().is_some_and(|v| v.len() <= 4096) { return Err("Invalid task update body".into()); }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(std::time::Duration::from_secs(15))
        .timeout(std::time::Duration::from_secs(90))
        .build().map_err(|_| "Unable to initialise native networking".to_string())?;
    let verb = if method == "GET" { reqwest::Method::GET } else { reqwest::Method::PATCH };
    let mut request = client.request(verb, url)
        .header(reqwest::header::ORIGIN, "https://c15c.github.io")
        .header(reqwest::header::ACCEPT, "application/json")
        .header(reqwest::header::CACHE_CONTROL, "no-store")
        .bearer_auth(token);
    if let Some(body) = body {
        request = request.header(reqwest::header::CONTENT_TYPE, "application/json").body(body);
    }
    let response = request.send().await.map_err(|e| {
        if e.is_timeout() { "Bridge request timed out".to_string() }
        else if e.is_connect() { "Native connection to the bridge failed (network or TLS)".to_string() }
        else { "Native bridge request failed".to_string() }
    })?;
    let status = response.status();
    if status.is_redirection() { return Err("Unexpected bridge redirect; request stopped".into()); }
    let body = response.text().await.map_err(|_| "Unable to read bridge response".to_string())?;
    Ok((status.as_u16(), body))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bridge_is_restricted() {
        let base = "https://orderly-bridge.example.workers.dev";
        assert!(is_bridge(&Url::parse(&format!("{base}/tasks")).unwrap(), "GET"));
        assert!(is_bridge(&Url::parse(&format!("{base}/tasks/12345678-1234-1234-1234-123456789abc")).unwrap(), "PATCH"));
        for bad in ["http://orderly-bridge.example.workers.dev/tasks",
          "https://orderly-bridge.example.workers.dev.evil.test/tasks",
          "https://other.example.workers.dev/tasks",
          "https://orderly-bridge.example.workers.dev/tasks?x=1",
          "https://orderly-bridge.example.workers.dev/tasks/anything",
          "https://user@orderly-bridge.example.workers.dev/tasks",
          "https://orderly-bridge.example.workers.dev:8443/tasks"] {
            assert!(!is_bridge(&Url::parse(bad).unwrap(), "GET"), "{bad}");
        }
        assert!(!is_bridge(&Url::parse(&format!("{base}/tasks")).unwrap(), "PATCH"));
        assert!(!is_bridge(&Url::parse(&format!("{base}/tasks")).unwrap(), "DELETE"));
    }
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![bridge_request])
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
