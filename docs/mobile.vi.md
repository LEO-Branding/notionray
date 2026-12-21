# Ứng dụng di động

[English](mobile.md) | Tiếng Việt

Ứng dụng di động là một lớp vỏ [Capacitor](https://capacitorjs.com) mỏng trong `mobile/`, chạy client web đã build (`dist/`) trong WebView native trên Android và iOS. Code web chỉ dành cho vỏ nằm ở `src/mobile/`; bản web chỉ nạp nó khi chạy trong vỏ.

## Yêu cầu

- Node 22
- Android: JDK 21 và Android SDK
- iOS: macOS và Xcode

## Build

Từ gốc repo:

```bash
npm run build                 # có thể kèm VITE_SERVER_URL=https://notes.example.com
cd mobile                     # các lệnh sau chạy trong mobile/
npm ci
npx cap sync
npx cap open android          # hoặc: npx cap open ios
cd ..                         # quay về gốc repo
```

Build và chạy từ Android Studio hoặc Xcode. Chạy lại `npm run build` và `npx cap sync` sau mỗi lần đổi client web.

## Cấu hình server

App chạy trên origin `https://localhost` (Android) và `capacitor://localhost` (iOS), nên server phải cho phép chúng cùng với origin web:

```
CORS_ORIGINS=https://localhost,capacitor://localhost,https://notes.example.com
```

Gốc server phải dùng `https://`. Android chặn lưu lượng `http://` không mã hoá, và trang chạy từ `https://localhost` không gọi được server `http://` (mixed content). Ô server vẫn nhận `http://`, nhưng app không tới được server như vậy.

## Đăng nhập

1. Nhập gốc server (địa chỉ `https://`, ví dụ `https://notes.example.com`) vào ô server, trừ khi bản build có `VITE_SERVER_URL`.
2. Bấm **Đăng nhập bằng trình duyệt**. App hiện một mã và mở trang duyệt thiết bị trong trình duyệt trong app.
3. Trình duyệt hiện trang duyệt phải đang đăng nhập cùng server đó. Nếu chưa, đăng nhập ở đó trước; mã vẫn được giữ. Trên iOS, trình duyệt trong app không dùng chung phiên với Safari nên có thể phải đăng nhập lại. Bạn cũng có thể mở trang duyệt trong bất kỳ trình duyệt nào đã đăng nhập server đó, trên máy nào cũng được: `https://notes.example.com/?thietBi=<mã>` với mã app đang hiện.
4. Kiểm tra mã trùng khớp, gõ lại 4 ký tự cuối rồi duyệt. Sau đó bấm **Mở app NotionRay** (deep link `notionray://login`) hoặc tự chuyển về app: quay lại app là app kiểm tra việc duyệt ngay, rồi lưu key của nó.

Trang duyệt không bao giờ hiện key. Nếu app chưa đăng nhập xong, chuyển về app lần nữa (mỗi lần quay lại là một lần kiểm tra), hoặc bấm **Thử lại** để lấy mã mới. Đường lui: dán một key tạo ở chỗ khác (Đồng bộ → **Quản lý key** trên một máy đã đăng nhập) vào ô key.

Mọi người dùng đã đăng nhập đều duyệt được thiết bị; không cần quyền admin.

## Biểu tượng

`node mobile/scripts/taoIconNative.mjs` tạo lại biểu tượng app native.

## CI

Workflow `android` build APK debug trên pull request có đụng tới app. Tải về từ artifact `notionray-debug-apk` của lần chạy.
