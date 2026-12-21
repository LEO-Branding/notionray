# Đóng góp cho NotionRay

[English](CONTRIBUTING.md) | Tiếng Việt

Cảm ơn bạn đã giúp. Trang này nói về cách cài đặt, các lệnh sẽ dùng và những quy tắc một thay đổi phải đạt trước khi được merge. Về kiến trúc, đọc [docs/architecture.vi.md](docs/architecture.vi.md); về giấy phép, xem [README.vi.md](README.vi.md).

## Cài đặt

Yêu cầu: Node 22 và npm.

```bash
npm ci
npm ci --prefix server
npm ci --prefix mcp
```

Hai lệnh sau là bắt buộc: project test `server` và `mcp` import các gói chỉ có trong hai thư mục đó, nên thiếu bước cài là cả `npm test` đỏ.

## Lệnh

| Lệnh | Việc |
| --- | --- |
| `npm run verify "--" --base origin/main` | Gate đầy đủ: mọi sensor, sinh `verification-report.json` và bản tóm tắt `.md` |
| `npm test` | Toàn bộ project vitest (`app`, `dist`, `harness`, `server`, `mcp`, `nhap`) |
| `npm run typecheck` | `tsc -b` cho app, node, harness và scripts. **Không** phủ `server/` hay `mcp/` |
| `npm run typecheck --prefix server` | Typecheck server (CI có chạy) |
| `npm run typecheck --prefix mcp` | Typecheck gói MCP (CI có chạy) |
| `npm run build` | `tsc -b && vite build`, rồi ghi `dist/version.json` |
| `npm run lint` | oxlint |
| `npm run dev` | Vite dev server. Trang công khai (`/p/`) cần server đồng bộ chạy kèm, nếu không sẽ hỏng ở dev |
| `npm run e2e "--" --project desktop --project mobile` | Spec Playwright chạy trên stack dev đang chạy |

Muốn chạy một file test hoặc một project, chạy từ gốc repo:

```bash
npx vitest run src/utils/pageTree.test.ts
npx vitest run --project server server/src/agentApi.test.ts
```

Đừng chạy vitest với `server/` làm thư mục hiện hành: bước thu thập test lỗi, terminal in FAIL nhưng exit code vẫn có thể là 0. Luôn kiểm tra dòng tổng kết có `Tests N passed` với N lớn hơn 0.

## Gate verify

Chạy khi thay đổi đã xong:

```bash
npm run verify "--" --base origin/main
```

- **Giữ nháy quanh `--`.** PowerShell 7 xoá `--` trần, nên CLI không thấy `--base`, không so sánh gì và báo pass mà không có lỗi nào. Dạng có nháy chạy đúng cả ở PowerShell lẫn Bash.
- **Commit trước.** Verify chỉ nhìn commit. Sửa chưa commit làm ba sensor dựa trên diff (quét secret, protected paths, kiểm migration) pass giả.
- **Exit code:** `0` là mọi sensor pass hoặc skip hợp lệ. `1` là có sensor fail: hãy sửa. `2` là gọi sai cú pháp: sửa lệnh, không sửa code.
- Một sensor chỉ được skip khi có lý do rõ, ví dụ sensor `e2e` skip ở local khi không đặt `E2E_BASE_URL`. CI đặt `E2E_REQUIRED=1`; khi đó thiếu stack, 0 kịch bản, một kịch bản bị skip hay Playwright exit khác 0 đều là fail.

### Protected paths

Một số đường dẫn quyết định chính luật chơi của gate: workflow CI, harness, công cụ build, `package.json`, các lockfile, `tsconfig*.json`, tầng persistence và vài nơi khác. Danh sách chính thức nằm ở [tools/harness/rules/protected-paths.json](tools/harness/rules/protected-paths.json). Pull request đụng một đường như vậy sẽ làm check `approval` đỏ cho tới khi maintainer gắn label `harness-approved`. Người đóng góp không tự gắn label này; hãy ghi trong mô tả PR đã đụng đường nào và vì sao.

## Test

- Viết test trước và xem nó fail, rồi mới implement. Không skip test một cách âm thầm.
- Kịch bản hành vi nằm ở [docs/agent/review-scenarios.md](docs/agent/review-scenarios.md). Mỗi `id` (`S02`, ...) có đúng một file `e2e/<id>.spec.ts`, và một test khẳng định hai tập này khớp nhau.
- Test server chạm PostgreSQL (ví dụ `db.test.ts`) tự skip khi không đặt `DATABASE_URL_TEST`. Chạy xanh không có nghĩa là chúng đã chạy; CI cấp service `postgres:16`.
- Fixture trông giống secret phải được dựng bằng cách ghép chuỗi, nếu không sensor `secret-scan` sẽ flag chính fixture.
- Vài guard test ở gốc `src/` đọc thẳng file CSS và bundle (token thiết kế phải đồng bộ, trần kích thước bundle, code đã gỡ không được sống lại). Chúng có thể đỏ ở nơi rất xa file bạn vừa sửa; hãy đọc thông báo của chúng trước khi sửa.

## Quy ước

- **Commit:** conventional commit, scope theo mảng, ví dụ `feat(server):`, `fix(ui):`, `feat(formula):`, `docs(spec):`.
- **Chữ giao diện:** mọi chuỗi hiển thị cho người dùng vào catalog `src/i18n/en/*` và `src/i18n/vi/*`. Test `chuoiCung` đếm số chuỗi tiếng Việt viết cứng theo từng file và chỉ cho số đó giảm.
- **Plugin:** lõi không bao giờ import plugin. Job CI `core-only` xoá các plugin riêng rồi typecheck, build và test lõi. Xem [docs/plugins.vi.md](docs/plugins.vi.md).
- **Comment:** giải thích *vì sao* (ràng buộc, cách vá tạm, luật nghiệp vụ), không kể code làm gì. Mô tả hành vi hiện tại, không kể lịch sử.
- **Ngôn ngữ của code:** identifier và comment phần lớn là tiếng Việt. Theo phong cách của code xung quanh; chữ mới hiển thị cho người dùng viết ở cả hai catalog.
- **Phạm vi:** tái dùng hệ thống có sẵn và sửa nhỏ nhất có thể tương thích. Không đổi logic nghiệp vụ một cách âm thầm, không nhân đôi một cài đặt đã có.
- **Không để sót:** không còn `TODO` hay `console.log` tạm trong diff.
- **Website:** thay đổi tagline, mục "Vì sao", "Tính năng", "So sánh" hay "Lộ trình" của README thì cập nhật `site/src/` (cả hai ngôn ngữ) trong cùng pull request. Xem [site/README.md](site/README.md).

## Secret

Không bao giờ commit secret. Mọi biến `VITE_*` bị nhúng vào bundle client công khai, nên không biến nào được chứa secret.

Để báo lỗ hổng bảo mật, làm theo [SECURITY.vi.md](SECURITY.vi.md) và đừng mở issue công khai.
