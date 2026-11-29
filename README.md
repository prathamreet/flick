# Flick

Fast, local-first photo and video cleaner for Android. Browse or pick any device folder, swipe left to queue unwanted items into your **Trash Bucket**, swipe right to keep, rescue any item from the bucket anytime, and move batches safely into Android's system Recycle Bin.

## Features

- **Folder browser first** — lists all photo & video folders on your device with path breakdown, search, pull-to-refresh, `0`-item visibility, **Set Done** tracking, **Review Again** for previously kept items, and **Browse Phone Folder...** (`ACTION_OPEN_DOCUMENT_TREE`).
- **Persistent Trash Bucket & Safe Rescue** — left swipe queues photos and videos into a persistent Bucket across folders and app restarts without interrupting every swipe. Open **Trash Bucket** to tap any item back to your deck, **Rescue All**, or confirm **Move to Recycle Bin**.
- **System Recycle Bin only** — committing your Bucket calls Android's `MediaStore.createTrashRequest` (API 30+), moving items to Android Recycle Bin for 30 days. Flick never performs permanent deletion (`createDeleteRequest` / `delete`).
- **Optional zero-popup Recycle Bin move** — on Android 12+, granting optional *Manage Media* access in **Settings** lets **Move to Recycle Bin** commit your queued Bucket without per-chunk OS confirmation prompts.
- **Photos & Videos + Limited Access** — supports `Photos & Videos`, `Photos Only`, and `Videos Only` filters, native video playback handoff, and Android 14+ **Manage Selected Photos** picker.
- **Offline & private** — zero network requests, zero analytics, `allowBackup: false`, `SYSTEM_ALERT_WINDOW` stripped from release builds, and blocked camera, microphone, audio, and location permissions.

## Quick Start

```bash
npm install
npm start        # Start Metro dev server
npm run web      # Preview sample folders in browser
npm test         # Run unit, security & 10k perf tests
npm run verify   # Typecheck + tests + Metro web bundle check
```

## CI & Tag-Based APK Releases (GitHub Actions)

- **CI ([ci.yml](.github/workflows/ci.yml)):** Runs typecheck, tests, dependency check, and web bundle verification on `main`.
- **APK Release ([release-apk.yml](.github/workflows/release-apk.yml)):** Triggers on `v*` tags (e.g. `v1.1.0`) or manual dispatch to build a signed `arm64-v8a` `flick-android.apk` with strictly increasing `versionCode` and publish to GitHub Releases:

`https://github.com/<USER>/<REPO>/releases/latest/download/flick-android.apk`

```powershell
git tag v1.1.0
git push origin v1.1.0
```

### One-Time Keystore Secret Setup

Add these 4 repository secrets under **GitHub -> Settings -> Secrets and variables -> Actions**:

1. Generate a persistent signing keystore once (keep `.jks` out of Git):
   ```powershell
   keytool -genkeypair -v -keystore flick-release.jks -storetype PKCS12 `
     -keyalg RSA -keysize 2048 -validity 10000 -alias flick
   ```
2. Base64-encode `flick-release.jks`:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("flick-release.jks")) | Set-Clipboard
   ```
3. Save the 4 GitHub Actions Secrets:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`

## License

[MIT](LICENSE)
