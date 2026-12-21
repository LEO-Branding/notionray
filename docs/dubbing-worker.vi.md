# Hợp đồng worker lồng tiếng

[English](dubbing-worker.md) | Tiếng Việt

Lồng tiếng là tuỳ chọn. Server không tự chạy nó: một tiến trình worker riêng poll một hàng đợi HTTP, tạo phụ đề (`phu_de`) hoặc track giọng lồng tiếng (`long_tieng`) cho một video YouTube rồi gửi kết quả về. Trang này là mọi thứ một worker cần để nói chuyện với server. Phần cơ bản về tài khoản, key và lỗi nằm ở [agent-api.vi.md](agent-api.vi.md). Có sẵn một worker tham chiếu thực hiện hợp đồng này tại https://github.com/LEO-Branding/notionray-dub-worker.

## Bật lên

| Ở đâu | Cài đặt |
| --- | --- |
| Server | `NOTIONRAY_DUBBING=1`. Chỉ đúng chuỗi `1` mới bật; để trống hoặc giá trị khác là tắt. |
| Build client | `VITE_NOTIONRAY_DUBBING=1`. |
| User thường | `DUBBING_MO_CHO_USER=1` cho phép user không phải admin xếp việc lồng tiếng (vô hiệu khi lồng tiếng đang tắt). |

Khi lồng tiếng tắt, `POST /api/agent/tasks` trả `404 dubbing_tat` cho `long_tieng` và cho `phu_de` có `longTiengSau`, và không ghi hàng task nào. Các route danh sách giọng, `/api/dubbing/*` và route demo không được đăng ký. Block `dubtrack` đã có trong trang vẫn hiển thị.

## Xác thực

Worker dùng một key **admin** (`Authorization: Bearer nk:<user>:<secret>`), tốt nhất là key chỉ dành cho nó để thu hồi độc lập. Admin thao tác trên task của mọi chủ: `GET /api/agent/tasks?trangThai=cho` liệt kê task đang chờ của tất cả mọi người, còn `nhan`, `tien-do`, `xong` và `loi` tìm task theo id trên mọi chủ. Trang và tệp mà worker đụng tới thuộc về chủ của task, không thuộc admin (xem các tham số `taskId` bên dưới). Với `DUBBING_MO_CHO_USER=1`, user thường chỉ gọi được `POST /api/agent/tasks` (giọng miễn phí, có trần ngày), `GET /api/agent/tasks/<id>` cho task của chính mình, `GET /api/agent/giong-local`, `GET /api/ai/tasks?pageId=<id>` và `GET /api/dubbing/oembed?v=<videoId>`; họ không gọi các route của worker.

## Vòng lặp

1. `GET /api/agent/tasks?trangThai=cho` trả `{ tasks: AgentTask[] }`, trong đó `AgentTask` là `{ id, loai, pageId, prompt, duLieu, trangThai, loi, createdAt }`. Giá trị `trangThai` khác, hoặc thiếu, là `400 invalid_body`. Chỉ nhận `loai` mà bạn hiểu (`phu_de`, `long_tieng`).
2. `POST /api/agent/tasks/<id>/nhan` nhận task một cách nguyên tử (`cho` sang `dang_chay`) → `200 {}`. Người khác nhận trước: `409 da_nhan`. Id lạ: `404 not_found`.
3. Đọc trang: `GET /api/agent/pages/<pageId>?taskId=<id>` trả trang của chủ task dạng `{ meta, markdown, matMat }`. Task phải `dang_chay` (hoặc bị quét treo đánh lỗi, xem bên dưới) và `pageId` của nó phải bằng đường dẫn; mọi trường hợp khác là `400 invalid_body`, không bao giờ âm thầm lùi về workspace của người gọi.
4. Chỉ với `long_tieng`, trong lúc làm: `POST /api/agent/tasks/<id>/tien-do` với `{ manifest }`, manifest cộng dồn tới lúc đó, để chủ trang nghe trước khi xong.
5. Tải audio: `POST /api/files?name=<tên>&taskId=<id>` với byte thô (bên dưới).
6. Kết thúc bằng `POST /api/agent/tasks/<id>/xong` với `{ markdown }`, hoặc báo lỗi bằng `POST /api/agent/tasks/<id>/loi` với `{ thongBao }`. Cả hai trả `200 {}`.

`GET /api/agent/tasks/<id>` đọc một task của chính người gọi dạng `{ task }` và trả `404` nếu không phải; khác với `nhan`, `tien-do`, `xong` và `loi`, nó không tìm xuyên các chủ, nên dành cho user đã tạo task (worker theo dõi các task nó đã nhận từ danh sách). Khi task `long_tieng` đang `dang_chay` và đã có `tien-do`, `task.ketQuaTam` giữ manifest từng phần mới nhất; các trạng thái khác không có trường này.

## Lỗi và thứ tự kiểm

| Route | Thứ tự kiểm |
| --- | --- |
| `/xong` | task tồn tại (404 `not_found`) → body hợp lệ (400 `invalid_body`, 413 `payload_too_large` nếu quá 1 MiB) → trạng thái cho phép chuyển (409 `sai_trang_thai`) |
| `/loi` | task tồn tại (404 `not_found`) → `thongBao` là chuỗi không rỗng (400 `invalid_body`) → trạng thái cho phép chuyển (409 `sai_trang_thai`); không kiểm 1 MiB, chỉ áp giới hạn body toàn cục 10 MiB |
| `/tien-do` | task tồn tại (404) → là `long_tieng` đang `dang_chay` (409 `khong_dang_chay`) → có `manifest` (400 `invalid_body`) → không quá 1 MiB (413 `payload_too_large`) → đúng khuôn (400 `invalid_body`) → mọi id tệp đều tồn tại và thuộc chủ (400 `file_khong_ton_tai`) → nối tiếp manifest đã lưu (409 `khong_noi_tiep`) → 503 `store_failed` nếu Postgres lỗi |

- `/xong` và `/loi` kiểm body **trước** trạng thái, nên body hỏng trên task đã kết thúc vẫn là 400 (413 với `/xong`) chứ không phải 409. Gọi `/xong` lần hai là `409 sai_trang_thai` và không nối thêm gì, nên gửi lại sau timeout là an toàn.
- `/xong` còn trả `404 not_found` (và đánh task lỗi `trang_da_xoa`) khi trang đã bị xoá, `400 file_khong_ton_tai` (và đánh task lỗi) khi manifest `long_tieng` trỏ tới tệp không tồn tại hoặc không thuộc chủ, và `503 store_failed` (và đánh task lỗi) khi không ghi được trang. Body markdown mà server gỡ xong chỉ còn rỗng là `400 invalid_body` và task vẫn `dang_chay`.
- Lỗi của `/tien-do` chỉ có nghĩa là server không nhận tiến độ đó. Cứ tiếp tục lồng tiếng và gọi `/xong` ở cuối. Gửi lại đúng manifest đã lưu là `200` (idempotent); bản ngắn hơn không bao giờ đè bản dài.
- Một lớp fence markdown bọc cả `markdown` được gỡ trước khi ghi (chỉ khi body có đúng hai dòng fence).

## Giới hạn thời gian

Một job nền chạy mỗi 15 phút. Task `dang_chay` quá **30 phút** (**90** với `long_tieng`) thành `loi` với "Worker không phản hồi"; task vẫn `cho` sau **60 phút** thành `loi` với "Chưa có worker nhận việc". Cái đầu chỉ là phỏng đoán theo thời gian, nên `/xong` đến muộn vẫn được nhận: task bị đánh lỗi đúng chuỗi đó chuyển `loi` → `xong` và được ghi như thường, còn việc tải tệp và đọc trang với `taskId` của nó vẫn hoạt động.

## Tải audio

`POST /api/files?name=<tên>&taskId=<id>`, body là byte thô, `Content-Type` đặt đúng mime audio (ví dụ `audio/mp4`). Trả `201 { id, url, name, mime, size }`; `url` là `/api/files/<id>`. Tối đa 10 MiB mỗi tệp (`413 too-large`), `name` bị cắt ở 200 ký tự, body rỗng là `400 empty`. Tải lại đúng byte đó cho cùng chủ trả `200` kèm `trung: true` và không tạo gì mới. Luôn truyền `taskId`: thiếu nó thì tệp nằm dưới tài khoản admin, và `tien-do` cùng `xong` báo `file_khong_ton_tai` với task của chủ khác. `taskId` mà server không đáp ứng được (người gọi không phải admin, task lạ, task không còn chạy) là `400 invalid_body`. Tệp tính vào trần lưu trữ của chủ task (`TRAN_TEP_MB_MOI_USER`, mặc định 200 MB) và vượt thì `413 quota-exceeded`. `GET /api/files/<id>` không cần key. Tệp audio mà không trang sống nào tham chiếu trong 30 ngày sẽ bị job nền xoá.

## Tạo task (để tham khảo)

`POST /api/agent/tasks` với `{ loai, pageId, … }` (`pageId` phải là trang sống của người gọi, nếu không là 404).

- `phu_de`: `duLieu: { url, videoId, longTiengSau?: { giong } }`. `url` phải là link YouTube và `videoId` là id 11 ký tự của nó. Có `longTiengSau` thì server tự tạo task `long_tieng` khi phụ đề xong (`201 { id, longTiengSau: true }`), cho chủ của task. Worker chỉ cần `duLieu.videoId`.
- `long_tieng`: `duLieu: { videoId, giong }`. `giong` là một giọng OpenAI (`alloy ash ballad coral echo fable onyx nova sage shimmer`, tính phí), hoặc một id giọng local `local:<slug>` (miễn phí, xem [Giọng local](#giọng-local)). Giá trị khác, `duLieu` quá 4 KB hoặc sai khuôn là `400 invalid_body`.
- User thường (với `DUBBING_MO_CHO_USER=1`) chỉ xếp được giọng local, tức giọng miễn phí (giọng OpenAI là `403 giong_chi_admin`) và bị trần `TRAN_LONG_TIENG_NGAY_MOI_USER` (3) task `long_tieng` mỗi 24 giờ cuộn (`429 het_luot_ngay`, admin miễn).
- Một `long_tieng` mà bảng phụ đề và giọng đã được lồng cho cùng chủ (cùng video, giọng và chữ trong bảng) ở trang khác có thể xong ngay bằng cách chép track đó: task được tạo ở trạng thái `xong`, không bao giờ hiện trong danh sách `cho`, và vẫn trả `201 { id }`.

## Phụ đề (`phu_de`)

Worker trả markdown, được nối vào trang: một bảng có ô tiêu đề đúng là `Thời gian | Gốc | Tiếng Việt` và ô thời gian dạng `mm:ss.d–mm:ss.d` (`h:mm:ss.d` từ một giờ). Một hàng chỉ được tính khi ô thời gian đọc được và điểm kết thúc sau điểm bắt đầu; hàng tiêu đề không tính.

## Track lồng tiếng (`long_tieng`)

Worker đọc trang (khối `youtube` **cuối cùng** của `videoId`, rồi bảng hợp lệ cuối cùng sau nó) và trả markdown gồm heading `## Lồng tiếng` cùng một khối `dubtrack` chứa manifest JSON. `/xong` thay khối đã có cùng `(videoId, giong)` và giữ nguyên khối của giọng khác. `/tien-do` nhận cùng manifest đó, lớn dần theo từng chunk.

| Trường | Luật |
| --- | --- |
| `videoId` | 11 ký tự, `A-Za-z0-9_-` |
| `giong` | chuỗi không rỗng, đúng giọng đã được yêu cầu |
| `taoLuc` | mốc thời gian ISO 8601 có múi giờ |
| `files` | mảng không rỗng của `{ id, url, ms }`; `url` bắt đầu bằng `/api/files/`, `ms` là số từ 0 |
| `segments` | mảng của `{ i, file, offset, dur, playStart, playDur }`, đều là số từ 0 |
| `phienBan` | tuỳ chọn, số nguyên từ 1 |

Luật của segment: `i` là số nguyên duy nhất, đếm trên **hàng hợp lệ** của bảng phụ đề, từ 0 (không phải vị trí hàng, nếu không việc tô sáng sẽ lệch sau hàng hỏng đầu tiên); `file` là chỉ số trong `files`; `offset + dur` không được vượt `ms` của tệp đó; `playStart` không được giảm. Manifest vi phạm là `400 invalid_body`. `segments[].heSo` là tuỳ chọn: hệ số tăng tốc worker đã áp để vừa khung thời gian (`1` là không tăng); app chỉ đọc nó, khi là số hữu hạn từ 1 đến 2, để hiện cảnh báo, còn server bỏ qua. Với `/tien-do`, manifest mới phải nối tiếp bản đã lưu: cùng `taoLuc`, `videoId` và `giong`, và `files` cùng `segments` đã lưu phải là tiền tố của bản mới (mỗi tệp cùng `id` và `url`).

## Giọng local

Các giọng clone cục bộ do worker sở hữu. Nó thay nguyên danh sách bằng `PUT /api/agent/giong-local` với `{ giong: [{ id, ten, moTa? }] }` → `200 { ok: true }` (một transaction, thứ tự là thứ tự hiển thị, idempotent). `GET /api/agent/giong-local` trả `{ giong: [{ id, ten, moTa }] }`. Body sai là `400 invalid_body` và không có gì đổi.

| Trường | Luật |
| --- | --- |
| `id` | khớp `^local:[a-z0-9-]{1,48}$`, không trùng trong danh sách |
| `ten` | 1 đến 64 ký tự sau khi trim |
| `moTa` | tuỳ chọn, tối đa 200 ký tự, mặc định rỗng |
| danh sách | tối đa 100 giọng |

Task nêu một giọng `local:` không còn trong danh sách bị từ chối với `400 giong_local_khong_con`. Đừng dùng lại một id cho bản thu khác: kho bản lồng tiếng dùng chung được khoá theo giọng, nên id bị dùng lại sẽ phát audio cũ. Đổi tên một giọng bằng cách chỉ đổi `ten`.
