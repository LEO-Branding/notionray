# Tự host bằng Docker Compose

[English](self-hosting.md) | Tiếng Việt

Chạy NotionRay trên máy của bạn bằng một lệnh: PostgreSQL, server đồng bộ/API và một web server tĩnh, ghép lại bởi `docker-compose.yml`.

## Bạn nhận được gì

- Ba service: `db` (PostgreSQL 16), `server` (server đồng bộ và API) và `web` (Caddy phục vụ app đã build và proxy `/api`, `/sync`, `/p/` tới `server`).
- Một volume, `db-data`, chứa toàn bộ dữ liệu.
- Chỉ `web` mở cổng. `server` và `db` chỉ truy cập được bên trong mạng Compose.
- Lồng tiếng và plugin không bật: chúng cần cờ build `VITE_*` (xem [plugins.vi.md](plugins.vi.md)), mà stack này không đặt.

## Yêu cầu

Docker Engine có Compose v2, chạy trên amd64 hoặc arm64. Build từ mã nguồn là tuỳ chọn, bước này chạy toàn bộ frontend build; nếu bị kill (exit 137), hãy tăng bộ nhớ cho Docker.

## Khởi động

```bash
docker compose up -d
```

Lệnh này tải `ghcr.io/leo-branding/notionray-server` và `ghcr.io/leo-branding/notionray-web`. Muốn tự build từ checkout của bạn:

```bash
GIT_SHA=$(git rev-parse HEAD) docker compose up -d --build
```

Khi tự build mà bỏ `GIT_SHA` thì `version.json` báo `000000000000`. Mở `http://localhost:8080`, rồi tạo API key đầu tiên (chỉ in một lần):

```bash
docker compose exec server node server/dist/cli/taoKey.js --user <id> --admin
```

`<id>` gồm chữ, số, `.`, `_`, `-`, tối đa 64 ký tự. Dán key vào mục Đồng bộ (Sync) ở sidebar.

## Cấu hình

Đặt trong file `.env` cạnh `docker-compose.yml`; Compose tự đọc.

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | `change-me` | Mật khẩu cơ sở dữ liệu. Đổi trước lần chạy đầu: PostgreSQL chỉ đặt mật khẩu khi volume còn trống. |
| `NOTIONRAY_PORT` | `8080` | Cổng `web` mở ra. Nhận cả dạng `127.0.0.1:8080` để chỉ nghe trên loopback. |
| `BASE_URL` | `http://localhost:8080` | Địa chỉ công khai của app, dùng cho link chia sẻ và thẻ Open Graph. Đổi cổng hay tên miền thì đổi theo. |
| `NOTIONRAY_LANG` | rỗng | Ngôn ngữ thông báo của server. |
| `LLM_API_KEY`, `LLM_PROVIDER`, `LLM_MODEL` | rỗng | Tính năng AI trong editor. |
| `TELEGRAM_BOT_TOKEN` | rỗng | Thông báo qua Telegram. |
| `NOTIONRAY_VERSION` | `latest` | Tag image sẽ chạy, ví dụ `0.1.2`. Đặt để ghim một bản phát hành. |
| `GIT_SHA` | `000000000000` | Commit mà `version.json` báo khi bạn tự build từ mã nguồn. |

Biến server khác ([`server/.env.example`](../server/.env.example)) thêm qua `docker-compose.override.yml` ở mục `services.server.environment`. `BIND_HOST` đã là `0.0.0.0` trong image để `web` tới được `server`; đừng đổi.

## HTTPS và tên miền

Stack chỉ nói HTTP. Hãy đặt reverse proxy riêng làm TLS trước cổng `web`, ví dụ Caddy trên máy chủ:

```
notes.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

Sau đó đặt `BASE_URL=https://notes.example.com` và `NOTIONRAY_PORT=127.0.0.1:8080` trong `.env`. Cổng Docker publish đi vòng qua tường lửa máy chủ như UFW, nên hãy gắn nó vào loopback khi proxy TLS chạy cùng máy. Proxy phải chuyển được WebSocket ở `/sync`.

Rate limit của route vô danh đếm theo địa chỉ khách. Sau proxy TLS mọi request đều đến từ proxy, nên nếu không cấu hình thêm thì mọi khách chung một xô rate limit. Khi MỌI request đều đi qua proxy đó, thêm đoạn sau vào khối tuỳ chọn toàn cục ở đầu `docker/Caddyfile`, để địa chỉ khách thật được đọc từ `X-Forwarded-For` của proxy:

```
servers {
	trusted_proxies static private_ranges
	trusted_proxies_strict
}
```

`trusted_proxies_strict` làm Caddy lấy địa chỉ phải nhất của `X-Forwarded-For`: không có nó Caddy lấy địa chỉ trái nhất, mà nginx, Traefik hay HAProxy nối thêm vào giá trị khách tự gửi, nên khách tự chọn được xô rate limit của mình.

Đừng đặt khi cổng web mở thẳng ra Internet: khách sẽ tự chọn được địa chỉ của mình.

Trên Docker Desktop (Windows hoặc macOS) và Docker rootless, cổng publish không giữ địa chỉ nguồn nên mọi khách chung một xô rate limit.

Sửa `.env` xong thì chạy lại `docker compose up -d`: Compose chỉ đọc file này lúc tạo container, nên `docker compose restart` bỏ qua thay đổi. `docker/Caddyfile` nằm trong image, nên bản đã sửa chỉ có tác dụng khi tự build từ mã nguồn: dùng lệnh build ở mục [Khởi động](#khởi-động), kể cả những lần nâng cấp sau, vì `docker compose pull` sẽ đưa image phát hành về và mất phần bạn sửa.

## Dữ liệu, sao lưu và nâng cấp

- `docker compose down` giữ dữ liệu; `docker compose down -v` xoá volume.
- Sao lưu: `docker compose exec -T db pg_dump -U notionray notionray > notionray.sql`
- Khôi phục vào volume mới: chạy `docker compose up -d db` trước (trước khi server tạo schema), rồi `docker compose exec -T db psql -U notionray notionray < notionray.sql`, rồi `docker compose up -d`.
- Nâng cấp: `git pull`, rồi `docker compose pull && docker compose up -d` (hoặc lệnh build ở trên nếu bạn tự build). Nếu có đặt `NOTIONRAY_VERSION` thì đổi giá trị đó trước. Schema tự tạo/cập nhật lúc server khởi động.

## Xử lý sự cố

- `curl http://localhost:8080/api/health` báo `status`, `db`, `shell` và `agent`.
- `docker compose logs server` cho biết vì sao server không khởi động.
- Không bao giờ thêm `ports:` cho `server` hay `db`: `db` có mật khẩu mặc định `change-me`, và server tin proxy đứng trước nó về địa chỉ khách, nên chỉ `web` được phép chạm tới.
