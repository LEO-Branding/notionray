# Plugin

[English](plugins.md) | Tiếng Việt

Plugin thêm thứ mà lõi không có sẵn. Hiện nay điểm mở rộng duy nhất là **đăng nhập**: một plugin có thể xác minh token của một nhà cung cấp danh tính bên ngoài rồi đổi lấy API key của NotionRay. Mọi thứ khác (đồng bộ, API agent, lồng tiếng) thuộc lõi. Không có plugin nào thì server vẫn chạy bình thường và người dùng đăng nhập bằng cách dán API key.

## Bật plugin

| Phía | Biến | Đọc khi |
| --- | --- | --- |
| Server | `NOTIONRAY_PLUGINS` | server khởi động |
| Client | `VITE_NOTIONRAY_PLUGINS` | build client (giá trị bị inline vào bundle công khai: đừng đặt bí mật vào đó) |

Cả hai là danh sách id plugin cách nhau dấu phẩy, mặc định rỗng (chỉ lõi). Id phải khớp `^[a-z0-9][a-z0-9-]*$`; khoảng trắng quanh id và id trùng được bỏ qua. Hãy bật cùng các id ở cả hai phía. Một plugin có thể cần thêm biến riêng; chúng được ghi trong `server/.env.example`.

## Cấu trúc thư mục

Một plugin là một cặp thư mục dùng chung id, mỗi thư mục có một `plugin.json`:

```text
server/src/plugins/<id>/index.ts   export  plugin: ServerPlugin
src/plugins/<id>/index.ts          export  plugin: ClientPlugin
src/plugins/<id>/public.ts         export  plugin: ClientPluginCongKhai   (chỉ khi plugin cung cấp đăng nhập)
plugin.json (ở cả hai thư mục)     { "id": "<id>", "rieng": true | false }
```

`id` trong `plugin.json`, `plugin.id` được export và tên thư mục phải trùng nhau. `"rieng": true` đánh dấu plugin riêng tư: lõi không bao giờ import nó (có test bảo đảm), và bản sao repo dành cho công khai bỏ các thư mục đó đi.

## Hợp đồng phía server

Từ `server/src/plugins/kieu.ts`:

```ts
export interface DanhTinhNgoai {
  id: string
  email: string
  role: VaiTro // 'admin' | 'user'
  jti: string // dùng một lần: cùng một jti bị từ chối ở lần thứ hai
  hetHan: Date
}

export type MaLoiXacMinh = 'token_hong' | 'thieu_claim' | 'id_hong' | 'khong_lien_lac_duoc'

export class LoiXacMinh extends Error {
  readonly ma: MaLoiXacMinh
  constructor(ma: MaLoiXacMinh, message: string, options?: { cause: unknown })
}

export type XacMinhDangNhap = (token: string) => Promise<DanhTinhNgoai>

export interface ServerPlugin<C = unknown> {
  id: string
  /** Ném khi thiếu/sai biến bắt buộc, để server không khởi động nửa vời. */
  docCauHinh(env: Record<string, string | undefined>): C
  taoXacMinhDangNhap?(cauHinh: C): XacMinhDangNhap
}
```

`docCauHinh` chạy một lần lúc khởi động cho mọi plugin được bật; kết quả của nó được truyền vào `taoXacMinhDangNhap`. Plugin cung cấp đăng nhập làm cho `POST /api/sso/exchange` tồn tại: client gửi `{ token }`, server gọi `XacMinhDangNhap` của bạn, từ chối `jti` dùng lại, ghi nhận user và vai trò, rồi trả `{ apiKey, apiKeyId, label, role }` kèm key mới. `LoiXacMinh` có mã `khong_lien_lac_duoc` (không liên lạc được với nhà cung cấp) thành `503`; mã khác thành `401`. Tối đa một plugin được bật có thể cung cấp đăng nhập.

## Hợp đồng phía client

Từ `src/plugins/kieu.ts`:

```ts
export interface DangNhapChuyenHuong {
  kieu: 'chuyen-huong'
  /** Tên dịch vụ đăng nhập hiện cho người dùng (vd. "id.example.com"). */
  ten: string
  url(tuyChon?: { hostname?: string; promptLogin?: boolean }): string
  truocKhiDi?(returnTo?: string): void
}

export type CachDangNhap = DangNhapChuyenHuong

export interface ClientPlugin {
  id: string
  dangNhap?: CachDangNhap
  hieuUngApp?: ComponentType
}

// Bản cho entry /p/: không kéo React hay phần còn lại của plugin vào bundle công khai.
export interface ClientPluginCongKhai {
  id: string
  dangNhap?: CachDangNhap
}
```

`dangNhap` cho app biết đưa người dùng đến đâu để đăng nhập và gọi dịch vụ là gì. Redirect là một kiểu đăng nhập (`kieu: 'chuyen-huong'`); lõi ẩn kiểu này khi app không chạy trên origin của server, vì lượt quay về không tới được app, và đưa ô dán key thay thế. Kiểu đăng nhập khác sẽ là một thành viên mới của union `CachDangNhap`. `hieuUngApp` là một component mà app mount một lần ở cấp cao nhất, ví dụ để hoàn tất bước quay về từ trang đăng nhập bằng cách gửi token tới `/api/sso/exchange`. Trang công khai (`/p/`) chỉ đọc `public.ts`, nên hãy giữ file đó không chứa React và không chạm vào đồng bộ.

## Khi có gì đó sai

| Tình huống | Kết quả |
| --- | --- |
| Id được bật không có thư mục, hoặc module không có export `plugin`, hoặc `plugin.id` khác tên thư mục | server không khởi động và nêu tên thư mục; build client lỗi nếu thiếu `src/plugins/<id>/index.ts` |
| `docCauHinh` ném lỗi | server không khởi động (`Plugin "<id>" cấu hình sai: …`) |
| Hai plugin được bật cùng cung cấp đăng nhập | server không khởi động; client ném lỗi |
| Không plugin nào được bật cung cấp đăng nhập | server vẫn chạy, ghi cảnh báo, và `/api/sso/exchange` trả 404 |
| Thư mục plugin có mặt nhưng id không được bật | server không nạp nó; client vẫn đóng gói mã của nó và chỉ không kích hoạt (xoá thư mục để loại khỏi bundle) |

## Đăng nhập khi không có plugin đăng nhập

- Key đầu tiên đến từ dòng lệnh trên server: `node server/dist/cli/taoKey.js --user <id> [--email <email>] [--admin]` in key đúng một lần. Dán nó vào mục Đồng bộ ở sidebar.
- Thêm key: sidebar, Đồng bộ, **Quản lý key**.
- Công cụ không dán được key dùng device login: `notionray-mcp login --url https://notes.example.com` hiện một mã và người dùng duyệt nó trong app (xem [agent-api.vi.md](agent-api.vi.md)).

## Kiểm thử riêng phần lõi

CI có job `core-only`: nó xoá mọi thư mục có `plugin.json` ghi `"rieng": true` bằng `npx tsx tools/build/xoaPluginRieng.ts`, rồi chạy typecheck, build, test và khởi động server với một API key. Đừng đặt `NOTIONRAY_PLUGINS` hay `VITE_NOTIONRAY_PLUGINS` trong job đó: id được bật mà thiếu thư mục làm build và test lỗi. Chỉ chạy script này ở máy cục bộ trên một checkout dùng một lần, vì nó xoá các thư mục đó.
