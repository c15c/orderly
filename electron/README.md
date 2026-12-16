# Orderly for Mac 0.1.12 (Electron)

This is the Chromium-based replacement for the Tauri desktop app. It uses the original Orderly website, with diagnostics targeting the separately deployed Vercel bridge. Requests use the renderer's standard fetch with Chromium's default system proxy settings and certificate validation. No proxy or certificate exceptions are configured. The browser renderer is sandboxed and has no Node access.

The app has a compact 378 × 760 resizable window, native traffic lights, a Dock icon, and an Always on Top setting saved locally under Orderly Window. Notion links open in the default browser.

Install the DMG from the successful **Build Orderly Electron for Mac** GitHub Actions run. Drag Orderly to Applications. The universal app is ad-hoc signed, not notarised; follow corporate application approval policies. The Chromium profile is separate from Tauri, so enter a configured bridge URL and its own access key in settings. The Vercel bridge is initially unconfigured; do not reuse or transfer credentials unless the hosting is authorised.

The CI smoke test launches the actual packaged app and checks the live Vercel bridge with a deliberately invalid non-secret credential (HTTP 401 expected), without reading or changing Notion tasks. It also checks the compact layout and Always on Top. Managed-device compatibility still requires a test on that device. Orderly Window > Connection Diagnostics gives the browser's transport error and whether the system proxy was selected, without exposing credentials.

Startup uses the original hidden title bar with a reserved header space. The window appears before navigation, with a 20-second navigation timeout and a retry menu. This recovery build deliberately excludes the experimental updater.

Drag the blank strip to the right of the native traffic lights to move the window. Task cards and buttons remain interactive.

Peek Mode is optional under Orderly Window. The right-edge tab counts Open and Waiting orders (not Radar suggestions); hover to reveal, move away to tuck. An ellipsis means the board has not reported a connected count. The tab stays local and the board keeps its normal refresh active. Turning Peek off restores the previous window position and Always on Top preference.

The Slide Over-inspired handle is 20 × 46 points, with a translucent graphite-style gradient, rounded exposed corners, count and chevron. Counts above 99 display as 99+. The existing native panel slides with a roughly 200 ms eased transition; its normal window controls are unchanged.
