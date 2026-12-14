# Orderly for Mac 0.1.4

The desktop app loads the existing Orderly GitHub Pages site in its own resizable macOS window. It uses the webview's original browser fetch for all requests, including the Cloudflare bridge. There is no native HTTP override or remote native command capability. Normal HTTPS certificate checks, CORS and bearer authentication remain in place. The website and Worker are unchanged.

The default window is 378 by 760 logical pixels. To float it over other windows, choose **Orderly Window > Always on Top** in the macOS menu bar. The setting defaults to off and is saved locally.

## Install

Open GitHub Actions, select the successful **Build Orderly for Mac** run for version 0.1.4, and download the **Orderly-macOS-universal** artifact. Unzip it, open the DMG and drag Orderly to Applications. The universal binary targets Intel and Apple Silicon. It is ad-hoc signed, not Apple notarized. Follow your organisation's application approval policy. No global Gatekeeper or certificate trust changes are needed.

The app needs internet access to load the site and connect to Notion. The existing bridge URL and key remain in the app's browser storage if previously saved; otherwise enter them again. No secrets are built in.

## Verification

CI checks ordinary WebKit fetch against the live Worker using a deliberately invalid non-secret key (HTTP 401 expected), checks desktop styling, tests window preference persistence and navigation, builds the universal DMG and verifies its version and signature. Playwright WebKit is a browser-level test, not a test of the installed app on a managed Mac. Corporate proxy and endpoint-security compatibility must still be confirmed on that Mac.
