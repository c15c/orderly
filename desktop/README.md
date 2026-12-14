# Orderly for Mac

The desktop app loads the existing Orderly GitHub Pages site in its own macOS window. It has no address bar, a hidden window title, native traffic-light controls and a minimum requested window width of 220 logical pixels. A desktop-only stylesheet makes narrow receipt cards more compact. The website and Cloudflare Worker remain unchanged; site updates are picked up on reload.

The native window is restricted to the Orderly site, with Notion receipt links opened through macOS. Version 0.1.3 uses Apple's native URLSession HTTP stack with system trust and proxy settings.<account>.workers.dev endpoint. The capability is limited to the Orderly page and main window; the native client rejects redirects and all other destinations and methods. No filesystem or shell capability is exposed. The same bridge Origin and bearer authentication are retained; other endpoints use ordinary browser fetch. The app has its own browser storage: enter the existing bridge URL and key once, and leave Remember connection on this device enabled on trusted Macs. No secrets are built in. The native client uses macOS system TLS and system proxy discovery; certificate and hostname validation remain enabled. Connection errors report a safe transport category rather than raw error details.

## Install
Open GitHub Actions, select the successful **Build Orderly for Mac** run, and download the **Orderly-macOS-universal** artifact. Unzip it, open the DMG and drag Orderly to Applications. The universal binary targets Intel and Apple Silicon. It is ad-hoc signed, not Apple notarized; macOS may block first launch. Only if you trust the build and your organization's policies allow it, follow the macOS Privacy & Security prompt to open it. No global Gatekeeper changes are needed.

The app needs internet access to load the site and connect to Notion. The native build is separate from the Pages deployment.

## Connectivity diagnostics
Version 0.1.3 uses Apple's URLSession rather than reqwest. macOS error domain and numeric codes are returned without credentials or raw URLs. The build tests the real Worker using a deliberately invalid non-secret key (HTTP 401 expected), then repeats the probe with the signed app binary inside the DMG before publishing the installer. On an installed Mac, run `/Applications/Orderly.app/Contents/MacOS/orderly --bridge-probe` to test the same transport without accessing Notion. No security checks are disabled and redirects are rejected.
