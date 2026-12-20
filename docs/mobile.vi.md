# Ứng dụng di động

[English](mobile.md) | Tiếng Việt

Ứng dụng di động là một lớp vỏ [Capacitor](https://capacitorjs.com) mỏng trong `mobile/`, chạy client web đã build (`dist/`) trong WebView native trên Android và iOS. Code web chỉ dành cho vỏ nằm ở `src/mobile/`; bản web không nạp nó trừ khi chạy trong vỏ hoặc đã cấu hình gốc server.

## Yêu cầu

- Node 22
- Android: JDK 21 và Android SDK
- iOS: macOS và Xcode

## Build

```bash
npm run build                 # ở gốc repo; có thể kèm VITE_SERVER_URL=https://notes.example.com
cd mobile && npm ci && npx cap sync
npx cap open android          # hoặc: npx cap open ios
```

Build và chạy từ Android Studio hoặc Xcode.

## Cấu hình server

App chạy trên origin `https://localhost` (Android) và `capacitor://localhost` (iOS), nên server phải cho phép chúng cùng với origin web:

```
CORS_ORIGINS=https://localhost,capacitor://localhost,https://notes.example.com
```

## Đăng nhập

1. Nhập gốc server (ví dụ `https://notes.example.com`) vào ô server, trừ khi bản build có `VITE_SERVER_URL`.
2. Đăng nhập qua trình duyệt. App mở trang duyệt thiết bị, rồi quay lại bằng deep link `notionray://login`.
3. Nếu deep link không quay lại được, dán khoá hiển thị trên trang duyệt vào app.

Mọi người dùng đã đăng nhập đều duyệt được thiết bị; không cần quyền admin.

## Biểu tượng

`node mobile/scripts/taoIconNative.mjs` tạo lại biểu tượng app native.

## CI

Workflow `android` build APK debug trên pull request có đụng tới app. Tải về từ artifact `notionray-debug-apk` của lần chạy.
