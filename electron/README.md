# Orderly for Mac 0.1.8 (Electron)

This is the Chromium-based replacement for the Tauri desktop app. It uses the original Orderly website, with diagnostics targeting the separately deployed Vercel bridge. Requests use the renderer's standard fetch with Chromium's default system proxy settings and certificate validation. No proxy or certificate exceptions are configured. The browser renderer is sandboxed and has no Node access.

The app has a compact 378 × 760 resizable window, a separate native title bar with traffic lights, a Dock icon, and an Always on Top setting saved locally under Orderly Window. Notion links open in the default browser.

Install the DMG from the successful **Build Orderly Electron for Mac** GitHub Actions run. Drag Orderly to Applications. The universal app is ad-hoc signed, not notarised; follow corporate application approval policies. The Chromium profile is separate from Tauri, so enter a configured bridge URL and its own access key in settings. The Vercel bridge is initially unconfigured; do not reuse or transfer credentials unless the hosting is authorised.

The CI smoke test launches the actual packaged app and checks the live Vercel bridge with a deliberately invalid non-secret credential (HTTP 401 expected), without reading or changing Notion tasks. It also checks the compact layout and Always on Top. Managed-device compatibility still requires a test on that device. Orderly Window > Connection Diagnostics gives the browser's transport error and whether the system proxy was selected, without exposing credentials.

## Updates

Orderly > Check for Updates checks the signed GitHub Releases feed using Electron's native updater. Ad-hoc builds cannot self-install and show the release page option instead. A Developer ID-signed and notarized universal build from the same Apple team must be installed once before in-app updates can work. See UPDATES.md for the release process. No update is installed using a custom shell script or by disabling macOS security.
