# Flick

Fast, local-first photo and video cleaner for Android. Browse or choose any device folder, swipe left to send items immediately to Android Recycle Bin, swipe right to keep, and mark completed folders as Done.

## Features

- **Folder browser first** — lists all photo & video folders on your device with path breakdown, search, `0`-item visibility, **Set Done** tracking, and **Browse Phone Folder...** (`ACTION_OPEN_DOCUMENT_TREE`).
- **Instant Android Recycle Bin** — left swipe calls Android's `MediaStore.createTrashRequest` (API 30+), moving photos and videos straight into the system Recycle Bin for 30 days. Flick has no permanent-delete or in-app restore command — restore or empty permanently from your device Recycle Bin.
- **Optional zero-popup swipe trash** — on Android 12+, granting optional *Manage Media* access in **Settings** lets left swipes send items to Recycle Bin without per-item OS prompts.
- **Photos & Videos** — supports `Photos & Videos`, `Photos Only`, and `Videos Only` filters with native video frame previews and playback handoff.
- **Offline & private** — zero network requests, zero analytics, and blocked camera, microphone, audio, and location permissions.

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
