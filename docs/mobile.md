# Mobile app

English | [Tiếng Việt](mobile.vi.md)

The mobile app is a thin [Capacitor](https://capacitorjs.com) shell in `mobile/` that runs the built web client (`dist/`) inside a native WebView on Android and iOS. The shell-only web code lives in `src/mobile/`; the web build loads it only when it runs inside the shell.

## Prerequisites

- Node 22
- Android: JDK 21 and the Android SDK
- iOS: macOS and Xcode

## Build

From the repo root:

```bash
npm run build                 # optionally VITE_SERVER_URL=https://notes.example.com
cd mobile                     # the next commands run in mobile/
npm ci
npx cap sync
npx cap open android          # or: npx cap open ios
cd ..                         # back to the repo root
```

Build and run from Android Studio or Xcode. Run `npm run build` and `npx cap sync` again after every change to the web client.

## Server setup

The app runs on the origins `https://localhost` (Android) and `capacitor://localhost` (iOS), so the server must allow them next to the web origin:

```
CORS_ORIGINS=https://localhost,capacitor://localhost,https://notes.example.com
```

The server root must use `https://`. Android blocks cleartext `http://` traffic, and a page served from `https://localhost` cannot call an `http://` server (mixed content). The server field accepts `http://` too, but the app cannot reach such a server.

## Signing in

1. Enter the server root (an `https://` address, for example `https://notes.example.com`) in the server field, unless the build has `VITE_SERVER_URL`.
2. Tap **Sign in with the browser**. The app shows a code and opens the device approval page in an in-app browser.
3. The browser that shows the approval page must be signed in to the same server. If it is not, sign in there first; the code is kept. On iOS the in-app browser does not share Safari's session, so you may have to sign in again. You can also open the approval page in any browser signed in to that server, on any device: `https://notes.example.com/?thietBi=<code>` with the code the app shows.
4. Check that the code matches, retype its last 4 characters and approve. Then tap **Open the NotionRay app** (the `notionray://login` deep link) or switch back to the app yourself: coming back to the app makes it check the approval at once, and it saves its key.

The approval page never shows a key. If the app does not finish signing in, switch back to it again (each return triggers a check), or tap **Try again** for a new code. As a fallback, paste a key made elsewhere (Sync → **Manage keys** on a signed-in device) into the key field.

Any signed-in user can approve a device; no admin rights are needed.

## Icons

`node mobile/scripts/taoIconNative.mjs` regenerates the native app icons.

## CI

The `android` workflow builds a debug APK on pull requests that touch the app. Download it from the run's `notionray-debug-apk` artifact.
