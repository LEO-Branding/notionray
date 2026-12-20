# Mobile app

English | [Tiếng Việt](mobile.vi.md)

The mobile app is a thin [Capacitor](https://capacitorjs.com) shell in `mobile/` that runs the built web client (`dist/`) inside a native WebView on Android and iOS. The shell-only web code lives in `src/mobile/`; the web build does not load it unless it runs inside the shell or a server root is configured.

## Prerequisites

- Node 22
- Android: JDK 21 and the Android SDK
- iOS: macOS and Xcode

## Build

```bash
npm run build                 # at the repo root; optionally VITE_SERVER_URL=https://notes.example.com
cd mobile && npm ci && npx cap sync
npx cap open android          # or: npx cap open ios
```

Build and run from Android Studio or Xcode.

## Server setup

The app runs on the origins `https://localhost` (Android) and `capacitor://localhost` (iOS), so the server must allow them next to the web origin:

```
CORS_ORIGINS=https://localhost,capacitor://localhost,https://notes.example.com
```

## Signing in

1. Enter the server root (for example `https://notes.example.com`) in the server field, unless the build has `VITE_SERVER_URL`.
2. Sign in through the browser. The app opens the device approval page, then returns through the `notionray://login` deep link.
3. If the deep link does not return, paste the key shown on the approval page into the app.

Any signed-in user can approve a device; no admin rights are needed.

## Icons

`node mobile/scripts/taoIconNative.mjs` regenerates the native app icons.

## CI

The `android` workflow builds a debug APK on pull requests that touch the app. Download it from the run's `notionray-debug-apk` artifact.
