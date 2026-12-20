# Hướng dẫn sử dụng

[English](usage.md) | Tiếng Việt

## Xuất / Nhập dữ liệu

Khu **Dữ liệu** (Data) ở cuối sidebar có các thao tác:

- **Xuất JSON**: tải toàn bộ workspace (mọi trang) ra một file `.json` — dùng để sao lưu hoặc chuyển sang máy khác.
- **Nhập JSON**: chọn một file `.json` đã xuất trước đó. Nhập chỉ **thêm** trang: mỗi trang nhập vào được cấp id mới nên trang hiện có không bao giờ bị ghi đè (file có id trang trùng nhau sẽ bị từ chối).
- **Nhập Markdown** và **Nhập HTML**: chọn một file `.md`/`.markdown` hoặc file HTML để tạo **một trang mới**. Các trang khác không bị ảnh hưởng, tiêu đề trang lấy theo tên file.

Menu **Thêm** (More) ở thanh trên của mỗi trang có **Xuất Markdown** và **Xuất PDF** cho trang đang mở.

## Cú pháp chart/diagram

Hai loại block đặc biệt chèn bằng slash menu (`/mermaid`, `/chart`) hoặc dán markdown chứa code fence tương ứng. Copy block ra ngoài vẫn giữ fence.

### `mermaid` — diagram

Nội dung là cú pháp [Mermaid](https://mermaid.js.org/) (flowchart, sequence diagram, ...), render thành SVG. Cú pháp lỗi hiển thị thông báo thân thiện tại chỗ, không làm crash trang.

````markdown
```mermaid
flowchart LR
  A[Bắt đầu] --> B{Điều kiện?}
  B -->|Có| C[Xong]
  B -->|Không| A
```
````

### `chart` — biểu đồ bar/line/pie

Nội dung là JSON, render bằng Chart.js. JSON không hợp lệ hiển thị thông báo lỗi thân thiện tại chỗ, không crash.

```chart
{"type": "bar", "labels": ["A", "B"], "datasets": [{"label": "x", "data": [1, 2]}]}
```

- `type`: `"bar"`, `"line"` hoặc `"pie"`.
- `labels`: mảng nhãn trục (string), đặt ở **cấp ngoài cùng**.
- `datasets`: mảng dataset, mỗi phần tử **bắt buộc** có `label` (string) và `data` (mảng số).

## Phân tích kích thước bundle

Soi thành phần bên trong entry bundle (khi cần điều tra vì sao entry phình, hoặc trước khi quyết định lazy-load thêm thứ gì): đặt `ANALYZE=1` rồi build như bình thường. Kết quả là `dist/stats.html` (treemap, kích thước gzip), mở bằng trình duyệt.

Cú pháp đặt biến môi trường khác nhau giữa các shell trên Windows:

```powershell
# PowerShell
$env:ANALYZE=1; npm run build
```

```bash
# Git Bash
ANALYZE=1 npm run build
```

## Build và test

`npm run build` chạy `tsc -b` (kiểm kiểu TypeScript strict) trước `vite build`. `npm test` chạy toàn bộ test. Lint riêng bằng `npm run lint`.
