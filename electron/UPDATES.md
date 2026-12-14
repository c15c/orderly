# Signed update releases

Orderly uses the built-in Electron/Squirrel.Mac updater with standard HTTPS and macOS signature enforcement. The current ad-hoc builds are not eligible for automatic updates. Do not publish them to the signed feed.

1. Obtain a Developer ID Application certificate and Apple notarization credentials for the authorized publisher. Use the electron-builder documented signing variables in a protected build environment, never in the repo. Install dependencies and generate build/icon.icns as in the existing Mac workflow.
2. Run npm run check then npm run dist:signed on macOS. Verify the signed app with codesign --verify --deep --strict and spctl --assess --type execute; verify the Developer ID team is consistent with the previous release. Verify notarization and smoke-test the packaged app. A real two-version upgrade must be tested before distribution.
3. Publish the tested universal ZIP, DMG and RELEASES.json together to a GitHub Release in c15c/orderly with tag v<version>. Use the same Apple team for all releases. Only the signed releases should be marked latest. Do not publish a draft or prerelease to the production feed.
4. Generate RELEASES.json using node make-update-feed.cjs path/to/universal.zip (writes beside the ZIP). Publish all assets before making the release latest. The native updater will refuse an incompatible signature. The metadata records the SHA-256 and byte size too.
5. Install the first signed DMG once. Subsequent signed builds can be downloaded and installed through Orderly > Check for Updates.

The browser deployment and Vercel bridge are independent. Existing Chromium user data and window preferences retain the same app name and app ID.
