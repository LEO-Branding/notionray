# Chính sách bảo mật

[English](SECURITY.md) | Tiếng Việt

## Báo lỗ hổng

Hãy báo vấn đề bảo mật một cách riêng tư. Đừng mở issue hay pull request công khai cho chúng.

Dùng tính năng báo lỗ hổng riêng tư của GitHub: mở tab **Security** của repo này và chọn **Report a vulnerability**. Hãy nêu điều bạn tìm thấy, các bước hoặc bản proof of concept để tái hiện, phiên bản hay commit đã thử, và kẻ tấn công có thể làm được gì.

Bạn sẽ nhận được xác nhận qua chính luồng riêng tư đó. Xin cho chúng tôi một khoảng thời gian hợp lý để sửa trước khi công bố.

## Phiên bản được hỗ trợ

Chỉ nhánh `main` mới nhất được hỗ trợ. Bản sửa nằm ở đó; các commit cũ không được vá.

## Phạm vi đáng báo

Đặc biệt hoan nghênh báo cáo về:

- Xác thực API key và agent key: key được chấp nhận khi không nên, truy cập vượt ngoài chủ của key, hoặc lộ secret.
- Trang riêng truy cập được qua `/p/` hoặc qua chia sẻ: trang chưa được chia sẻ, hoặc chia sẻ theo cây lộ nhiều hơn mức cần.
- Form công khai: gửi phản hồi vượt giới hạn, đọc phản hồi của người khác, hoặc chèn nội dung.
- Upload file: kiểm tra loại hay kích thước bị vượt qua, hoặc file được phục vụ theo cách chạy nội dung của kẻ tấn công.
- Webhook tác vụ ký HMAC: chữ ký có thể giả mạo, phát lại gây hại, hoặc bị bỏ qua.
- Cross-site scripting hoặc chèn HTML trong trang, trang công khai hay file xuất.

## Ngoài phạm vi

- Vấn đề cần máy chủ, cơ sở dữ liệu hay trình duyệt đã bị chiếm sẵn.
- Kết quả của công cụ quét tự động mà không chứng minh được tác động.
- Từ chối dịch vụ bằng cách gửi lượng truy cập rất lớn.
- Lỗi trong cấu hình triển khai của riêng bạn, như mật khẩu yếu do bạn chọn hay cổng database để mở.

## Lưu ý cho người chạy server

Mọi biến `VITE_*` bị nhúng vào bundle client công khai, nên đừng bao giờ đặt secret vào đó. Chỉ giữ API key, `LLM_API_KEY` và secret webhook trong môi trường của server.
