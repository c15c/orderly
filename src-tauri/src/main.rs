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

// URLSession uses Apple's native HTTP stack rather than a Rust TLS/HTTP client.
#[cfg(target_os = "macos")]
fn native_request(url: &Url, method: &str, token: &str, body: Option<&str>) -> Result<(u16, String), String> {
    use std::ffi::{CStr, CString, c_char, c_int};
    extern "C" {
        fn orderly_urlsession_request(url: *const c_char, method: *const c_char,
            token: *const c_char, body: *const c_char, status: *mut c_int) -> *mut c_char;
        fn orderly_free(value: *mut c_char);
    }
    let url = CString::new(url.as_str()).map_err(|_| "Invalid bridge URL")?;
    let method = CString::new(method).map_err(|_| "Invalid method")?;
    let token = CString::new(token).map_err(|_| "Invalid bridge key")?;
    let body = body.map(CString::new).transpose().map_err(|_| "Invalid task update body")?;
    let mut status = 0;
    // The native function copies all inputs into Foundation objects before starting
    // asynchronous work; the returned buffer is owned until orderly_free.
    let result = unsafe {
        orderly_urlsession_request(url.as_ptr(), method.as_ptr(), token.as_ptr(),
            body.as_ref().map_or(std::ptr::null(), |s| s.as_ptr()), &mut status)
    };
    if result.is_null() { return Err("Mac URLSession: unable to allocate response".into()); }
    let text = unsafe {
        let text = CStr::from_ptr(result).to_string_lossy().into_owned();
        orderly_free(result);
        text
    };
    if status == 0 { return Err(text); }
    Ok((status as u16, text))
}
#[cfg(not(target_os = "macos"))]
fn native_request(_: &Url, _: &str, _: &str, _: Option<&str>) -> Result<(u16, String), String> {
    Err("Native bridge is available on macOS only".into())
}

fn request_bridge(url: String, method: String, token: String, body: Option<String>) -> Result<(u16, String), String> {
    let url = Url::parse(&url).map_err(|_| "Invalid bridge URL".to_string())?;
    if !is_bridge(&url, &method) { return Err("Unsupported Orderly bridge request".into()); }
    if token.is_empty() || token.len() > 4096 || !token.bytes().all(|b| (33..=126).contains(&b)) {
        return Err("Invalid bridge key: use printable ASCII without spaces".into());
    }
    if method == "GET" && body.is_some() { return Err("Unexpected request body".into()); }
    if method == "PATCH" && !body.as_ref().is_some_and(|v| v.len() <= 4096) {
        return Err("Invalid task update body".into());
    }
    native_request(&url, &method, &token, body.as_deref())
}

#[tauri::command]
async fn bridge_request(url: String, method: String, token: String, body: Option<String>) -> Result<(u16, String), String> {
    tauri::async_runtime::spawn_blocking(move || request_bridge(url, method, token, body))
        .await.map_err(|_| "Mac bridge background task failed".to_string())?
}

// Read-only, intentionally invalid credential. This verifies real connectivity
// and the expected Worker authentication response without accessing Notion.
fn bridge_probe() -> Result<(), String> {
    let (status, body) = request_bridge(
        "https://orderly-bridge.cisco-sara.workers.dev/tasks".into(),
        "GET".into(), "orderly-connectivity-probe-not-a-secret".into(), None)?;
    if status != 401 || !body.contains("Invalid access key") {
        return Err(format!("Bridge probe expected Worker HTTP 401, got HTTP {status}"));
    }
    println!("Orderly bridge probe passed: Worker HTTP 401 (expected)");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid_key_is_rejected_before_networking() {
        let url = "https://orderly-bridge.example.workers.dev/tasks";
        for key in ["", "bad key", "bad\r\nheader", "non-ascii-ç"] {
            assert!(request_bridge(url.into(), "GET".into(), key.into(), None).unwrap_err().starts_with("Invalid bridge key"));
        }
    }
    #[test]
    #[cfg(target_os = "macos")]
    #[ignore = "requires live Cloudflare connectivity"]
    fn actual_worker_transport() { bridge_probe().expect("live Worker transport"); }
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
    if std::env::args().nth(1).as_deref() == Some("--bridge-probe") {
        if let Err(error) = bridge_probe() {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }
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
