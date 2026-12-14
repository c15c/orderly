# Orderly for Mac

The desktop app loads the existing Orderly GitHub Pages site in its own macOS window. It has no address bar, a hidden window title, native traffic-light controls and a minimum requested window width of 220 logical pixels. A desktop-only stylesheet makes narrow receipt cards more compact. The website and Cloudflare Worker remain unchanged; site updates are picked up on reload.

The native window is restricted to the Orderly site, with Notion receipt links opened through macOS. No remote IPC capabilities or native plugins are enabled. The same bridge origin and authentication are retained. The app has its own browser storage: enter the existing bridge URL and key once, and leave Remember connection on this device enabled on trusted Macs. No secrets are built in.

## Install
Open GitHub Actions, select the successful **Build Orderly for Mac** run, and download the **Orderly-macOS-universal** artifact. Unzip it, open the DMG and drag Orderly to Applications. The universal binary targets Intel and Apple Silicon. It is ad-hoc signed, not Apple notarized; macOS may block first launch. Only if you trust the build and your organization's policies allow it, follow the macOS Privacy & Security prompt to open it. No global Gatekeeper changes are needed.

The app needs internet access to load the site and connect to Notion. The native build is separate from the Pages deployment.
