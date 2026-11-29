# Flick

Fast, local-first photo triage for Android. Swipe left to mark unwanted photos for deletion, swipe right to keep, work through 10,000+ gallery photos in manageable rolls, and confirm deletions in a review grid before anything leaves your phone.

## Features

- **Swipe left to Toss, swipe right to Keep** — native-driver gesture deck (`PanResponder` + `Animated`) with accessible button controls and instant multi-step **Undo**.
- **End-of-session safety gate** — every left-swiped photo waits in a 3-column **Review Roll** grid where you can tap to rescue keepers or long-press to inspect before Android's system delete prompt runs.
- **Built for 10,000+ photo libraries** — cursor-paginated MediaStore loading (`200` assets/page), `O(1)` per-swipe `Set`-backed progress tracking, debounced persistence, and scope filters (`All Photos`, `Screenshots`, device albums, `Newest First` / `Oldest First`, and `25` / `50` / `100` roll sizes).
- **Offline & private** — zero network requests, zero analytics/telemetry, zero accounts, and strictly minimal Android image permissions (`READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE`).
- **Darkroom & Daylight themes** — follows your system theme by default with a manual switcher (`Darkroom`, `Daylight`, `System`), plus Android `Reduce Motion` and `BackHandler` support.

## Quick Start

```bash
npm install
npm start        # Open on Android with Expo Go
npm run web      # Preview sample contact sheet in browser
npm test         # Run unit, config & 10k-scale performance tests
npm run verify   # Typecheck + tests + Metro web bundle check
```

## CI & Tag-Based APK Releases (GitHub Actions)

- **CI ([ci.yml](.github/workflows/ci.yml)):** Runs typecheck, tests, and bundle verification on every push/PR to `main` (no APK release).
- **APK Release ([release-apk.yml](.github/workflows/release-apk.yml)):** Triggers when you push a `v*` tag (e.g. `v1.0.0`, `v1.0.1`) or run manually, building a signed `flick-android.apk` with strictly increasing `versionCode` and publishing it to the GitHub Release:

`https://github.com/<USER>/<REPO>/releases/latest/download/flick-android.apk`

Because every release uses the same signing keystore and a strictly higher `versionCode`, downloading and installing `flick-android.apk` on your phone **overwrites the existing app cleanly and keeps your saved photo triage progress**.

```powershell
git tag v1.0.0
git push origin v1.0.0
```

### One-Time Keystore Secret Setup

Add these 4 repository secrets under **GitHub → Settings → Secrets and variables → Actions**:

1. Generate a persistent signing keystore once:
   ```bash
   keytool -genkeypair -v -keystore flick-release.jks -storetype PKCS12 \
     -keyalg RSA -keysize 2048 -validity 10000 -alias flick
   ```
2. Base64-encode `flick-release.jks` (never commit the `.jks` file):
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("flick-release.jks")) | Set-Clipboard
   ```
3. Save the 4 GitHub Actions Secrets:
   - `ANDROID_KEYSTORE_BASE64` — the base64 string from step 2
   - `ANDROID_KEYSTORE_PASSWORD` — keystore password you chose
   - `ANDROID_KEY_ALIAS` — `flick`
   - `ANDROID_KEY_PASSWORD` — key password you chose

## License

[MIT](LICENSE)
