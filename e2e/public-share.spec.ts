import { expect, test } from '@playwright/test'
import pg from 'pg'
import { createHash, randomBytes } from 'node:crypto'

// Seed một API key thẳng vào Postgres — cùng cách với two-tabs.spec.ts (bỏ
// qua luồng SSO, không cần thiết cho e2e chia sẻ trang công khai).
const DB_URL = process.env.DATABASE_URL_TEST ?? 'postgres://postgres:test@localhost:5432/notion_test'

async function seedApiKey(): Promise<string> {
  const secret = randomBytes(32).toString('hex')
  const hash = createHash('sha256').update(secret).digest('hex')
  const pool = new pg.Pool({ connectionString: DB_URL })
  // Dọn sạch mọi Y.Doc còn sót từ lần chạy trước — xem two-tabs.spec.ts:14-21
  // để biết lý do BẮT BUỘC (không phải dọn dẹp thừa).
  await pool.query(`DELETE FROM documents WHERE name LIKE 'e2e/%'`)
  // Dọn cả link công khai của lần chạy trước. Không dọn thì slug cũ vẫn chiếm
  // chỗ, lần chạy sau rơi vào nhánh thêm hậu tố ngẫu nhiên — và sau MAX_SLUG_TRIES
  // lượt, POST /api/public trả 500 nên spec đỏ vì lý do chẳng liên quan gì.
  await pool.query(`DELETE FROM public_links WHERE owner = 'e2e'`)
  await pool.query(
    `INSERT INTO api_keys (username, id, hash, label, created_at) VALUES ('e2e', 'e2etest1', $1, 'e2e', now())
     ON CONFLICT (username, id) DO UPDATE SET hash = EXCLUDED.hash`,
    [hash],
  )
  await pool.end()
  return `nk:e2e:${secret}`
}

async function openApp(page: import('@playwright/test').Page, apiKey: string, deviceId: string) {
  await page.goto('/')
  await page.evaluate(
    (v) => localStorage.setItem('notion-test:sync', v),
    JSON.stringify({ apiKey, deviceId, deviceLabel: deviceId }),
  )
  await page.reload()
}

/**
 * Bài test DUY NHẤT chứng minh route `/p/*` + entry build thứ hai thật sự
 * hoạt động end-to-end. Unit test không chạm tới được: chúng chạy trên module
 * nguồn, không qua tầng định tuyến của Vite dev / Caddy.
 *
 * Context ẩn danh (`browser.newContext()` mới, không storageState) là điểm mấu
 * chốt: nó chứng minh trang mở được KHÔNG cần khoá API nào. Chỉ context CHỦ
 * TRANG (`page`) mới được seed API key + `notion-test:sync` — thiếu bước này,
 * `publicLinksApi.ts` (hàm `goi()`) throw ngay phía client trước khi bắn bất
 * kỳ fetch nào ('Chưa kết nối đồng bộ…'), khiến `share-toggle` luôn bị revert
 * bất kể backend có chạy hay không.
 */
test('công khai trang → khách vãng lai đọc được → thu hồi → 404', async ({ page, browser, request }) => {
  const apiKey = await seedApiKey()
  await openApp(page, apiKey, 'e2e-publicshare')

  // Tạo trang mới và gõ nội dung nhận dạng được.
  await page.getByTestId('create-page-button').click()
  await page.getByTestId('page-title-input').fill('Trang công khai E2E')
  await page.locator('.bn-editor').click()
  await page.keyboard.type('NOI DUNG CONG KHAI E2E')
  // Xuống dòng rồi tạo một heading — mục lục chỉ tồn tại khi bài có heading.
  await page.keyboard.press('Enter')
  await page.keyboard.type('# Phan Hai E2E')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Noi dung phan hai.')

  // Công khai.
  await page.getByTestId('share-button').click()
  // .click() chứ KHÔNG .check(): công tắc là controlled input, `checked` bám
  // theo slug do server trả về, nên nó chỉ lật SAU khi POST /api/public xong.
  // .check() đòi state đổi ngay trong lượt click và fail trước khi mạng kịp trả.
  await page.getByTestId('share-toggle').click()
  await expect(page.getByTestId('share-url')).toHaveValue(/\/p\/trang-cong-khai-e2e/)
  await expect(page.getByTestId('share-toggle')).toHaveAttribute('aria-checked', 'true')
  const url = await page.getByTestId('share-url').inputValue()
  // Hai đường tắt sang bản công khai phải trỏ đúng chỗ ô URL đang hiện. Kiểm
  // href chứ không bấm: bấm mở tab mới, mà đúng cái tab đó đã được kiểm kỹ ngay
  // bên dưới bằng context khách vãng lai.
  await expect(page.getByTestId('share-open')).toHaveAttribute('href', url)
  await expect(page.locator('[data-testid^="page-public-link-"]').first()).toHaveAttribute(
    'href',
    new URL(url).pathname,
  )

  // Thẻ meta phải do SERVER chèn. KHÔNG dùng expect(page).toHaveTitle(...):
  // PublicPage.tsx cũng set document.title phía client, nên assertion đó xanh
  // kể cả khi server không chèn gì — đúng thứ ta cần chứng minh là KHÔNG xảy
  // ra. request.get() không chạy JS nên nó thấy đúng thứ trình unfurl thấy.
  const vo = await request.get(url)
  expect(vo.status()).toBe(200)
  const html = await vo.text()
  expect(html).toContain('<title>Trang công khai E2E</title>')
  expect(html).toContain('property="og:title"')
  // Nội dung ghi chú KHÔNG được nằm trong vỏ — trình unfurl không được thấy nó.
  expect(html).not.toContain('NOI DUNG CONG KHAI E2E')

  // Khách vãng lai: context hoàn toàn mới, không cookie, không localStorage.
  const khach = await browser.newContext()
  const trangKhach = await khach.newPage()
  // Tải LẠI cho tới khi thấy nội dung, thay vì goto một lần rồi kỳ vọng may
  // mắn: server chỉ ghi Y.Doc xuống Postgres sau debounce 2s (collab.ts), nên
  // ngay sau khi gõ thì bản trong DB còn thiếu chữ vừa nhập. Đây đúng là điều
  // SharePopover đã báo trước với người dùng ("có thể phải chờ vài giây"), nên
  // test phải mô phỏng chính hành vi đó chứ không phải chờ cứng một con số.
  await expect(async () => {
    await trangKhach.goto(url)
    await expect(trangKhach.getByTestId('public-title')).toHaveText('Trang công khai E2E')
    await expect(trangKhach.getByText('NOI DUNG CONG KHAI E2E')).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20_000 })
  // Chỉ đọc: không có ô tiêu đề sửa được, không có nút chia sẻ.
  await expect(trangKhach.getByTestId('page-title-input')).toHaveCount(0)
  await expect(trangKhach.getByTestId('share-button')).toHaveCount(0)

  // Mục lục: màn hình mặc định của Playwright là 1280x720, nay đã NẰM TRONG dải
  // gạch (≥1024px) nên phải thu cửa sổ xuống mới còn nút nổi + lớp phủ.
  await trangKhach.setViewportSize({ width: 900, height: 700 })
  await expect(trangKhach.getByTestId('public-toc-fab')).toBeVisible()
  await trangKhach.getByTestId('public-toc-fab').click()
  const sheet = trangKhach.getByTestId('public-toc-overlay')
  await expect(sheet.getByRole('button', { name: 'Phan Hai E2E' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Phan Hai E2E' }).click()
  // Chọn một mục thì lớp phủ đóng và URL mang hash của block được chọn.
  await expect(sheet).toHaveCount(0)
  await expect(trangKhach).toHaveURL(/#.+/)

  // Ở cửa sổ rộng, mục lục là dải gạch cố định chứ không phải nút nổi. 1280px
  // là viewport desktop phổ thông — nó phải nằm ở phía dải gạch của mốc 1024px.
  await trangKhach.setViewportSize({ width: 1280, height: 900 })
  await expect(trangKhach.getByTestId('public-toc')).toBeVisible()
  await expect(trangKhach.getByTestId('public-toc-fab')).toBeHidden()
  // Thu gọn: chỉ có gạch, chữ bị ẩn. Hover vào dải mới nở ra danh sách chữ.
  const secondSectionItem = trangKhach.getByTestId('public-toc').getByRole('button', { name: 'Phan Hai E2E' })
  await expect(secondSectionItem.locator('.public-toc-text')).toBeHidden()
  await trangKhach.getByTestId('public-toc').hover()
  await expect(secondSectionItem.locator('.public-toc-text')).toBeVisible()

  // Nút mở rộng đổi bề rộng cột nội dung.
  await expect(trangKhach.getByTestId('public-layout')).toHaveAttribute('data-width', 'normal')
  await trangKhach.getByTestId('public-width-toggle').click()
  await expect(trangKhach.getByTestId('public-layout')).toHaveAttribute('data-width', 'full')

  // Thu hồi rồi khách vào lại → màn không tìm thấy.
  await page.getByTestId('share-revoke').click()
  // Chờ thu hồi THẬT SỰ xong (ô URL biến mất) trước khi khách vào lại — DELETE
  // cũng bất đồng bộ, goto sớm thì vẫn đọc được trang và spec đỏ oan.
  await expect(page.getByTestId('share-url')).toHaveCount(0)
  await trangKhach.goto(url)
  await expect(trangKhach.getByTestId('public-not-found')).toBeVisible()

  // Link đã thu hồi: vỏ trả 404 và không có thẻ og — link chết không có preview.
  const voSauThuHoi = await request.get(url)
  expect(voSauThuHoi.status()).toBe(404)
  expect(await voSauThuHoi.text()).not.toContain('og:title')
  await khach.close()
})

/**
 * Kịch bản CÂY: công khai TRANG CHA, khách đọc được TRANG CON qua
 * quyền suy từ cây ở server — rồi kéo trang con RA làm trang gốc, quyền phải
 * mất NGAY ở request kế tiếp, không cache, không cần một bước "đồng bộ lại"
 * nào khác. Route `/p/:slug/:pageId` và đường kéo-thả-đổi-cha
 * chỉ thật sự nói chuyện được với nhau qua tầng định tuyến thật —
 * unit test của cả hai phía đều chạy trên module nguồn, không chạm HTTP.
 */
test('công khai cha → khách đọc được trang con → kéo con ra ngoài → 404', async ({ page, browser, request }) => {
  const apiKey = await seedApiKey()
  await openApp(page, apiKey, 'e2e-public-tree')

  // Trang cha, rồi trang con TRONG nó — nội dung trang con nhận diện được.
  await page.getByTestId('create-page-button').click()
  await page.getByTestId('page-title-input').fill('Trang Cha E2E')

  const rowCha = page.locator('.page-item', { hasText: 'Trang Cha E2E' })
  // Nút "+" ngay trong hàng của cha — không cần tự suy ra id của cha để dựng
  // testid `create-child-button-<id>`, khác hẳn id trang CON mà ta bắt buộc
  // phải biết bên dưới (để dựng URL khách vãng lai ghé).
  await rowCha.locator('.create-child-button').click()
  await page.getByTestId('page-title-input').fill('Trang Con E2E')
  await page.locator('.bn-editor').click()
  await page.keyboard.type('NOI DUNG CON E2E')

  const rowCon = page.locator('.page-item', { hasText: 'Trang Con E2E' })
  // Lấy id trang con từ DOM sidebar: testid handle kéo-thả mang sẵn id, không
  // cần thêm cơ chế lộ id nào khác chỉ để phục vụ test.
  const handleConTestId = await rowCon.locator('[data-testid^="page-drag-handle-"]').getAttribute('data-testid')
  if (handleConTestId === null) throw new Error('Không lấy được id trang con từ handle kéo-thả')
  const childId = handleConTestId.replace('page-drag-handle-', '')

  // Công khai trang CHA — đang đứng ở trang con vừa tạo nên phải chọn lại cha
  // trước khi mở bảng Chia sẻ (bảng thao tác trên trang ĐANG MỞ).
  await rowCha.locator('.page-button').click()
  await page.getByTestId('share-button').click()
  await page.getByTestId('share-toggle').click()
  await expect(page.getByTestId('share-url')).toHaveValue(/\/p\/trang-cha-e2e/)
  await expect(page.getByTestId('share-toggle')).toHaveAttribute('aria-checked', 'true')
  // soTrangCon tính THUẦN từ `pages` cục bộ (App.tsx, getDescendantIds) — không
  // qua mạng, nên khẳng định được ngay, không cần poll như phần nội dung bên
  // dưới. Bảng phải tự nói con số, không để
  // người dùng đoán quyền đọc lan tới đâu.
  await expect(page.getByText('VÀ 1 trang con bên trong', { exact: false })).toBeVisible()
  const url = await page.getByTestId('share-url').inputValue()
  const childUrl = `${url}/${encodeURIComponent(childId)}`

  // Khách vãng lai (context hoàn toàn mới, không cookie/localStorage) mở
  // THẲNG url trang CON — chưa từng ghé trang cha. Poll cho tới khi CẢ HAI ghi
  // chú cần thiết đã qua khỏi debounce ghi DB 2s của collab.ts: bản ghi
  // `parentId` của con trong workspace doc (để server tính được nó thuộc cây
  // của cha) VÀ nội dung trang con trong chính Y.Doc của nó. Cùng lý do "chờ
  // bằng retry, không chờ cứng một con số" đã giải thích ở test phía trên.
  const khach = await browser.newContext()
  const trangKhach = await khach.newPage()
  await expect(async () => {
    await trangKhach.goto(childUrl)
    await expect(trangKhach.getByTestId('public-title')).toHaveText('Trang Con E2E')
    await expect(trangKhach.getByText('NOI DUNG CON E2E')).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20_000 })
  // Breadcrumb quay về cha — route trả đúng `rootTitle` lấy từ cây, không chỉ
  // đúng nội dung trang con.
  await expect(trangKhach.getByTestId('public-breadcrumb-root')).toHaveText('Trang Cha E2E')

  // Vỏ HTML (request KHÔNG chạy JS, đúng thứ trình unfurl thấy) phải mang
  // đúng og:title của TRANG CON — điều unit test (chạy trên module nguồn,
  // không qua định tuyến Vite dev/Caddy) không chứng minh được.
  const vo = await request.get(childUrl)
  expect(vo.status()).toBe(200)
  const html = await vo.text()
  expect(html).toContain('<title>Trang Con E2E</title>')
  expect(html).toContain('property="og:title"')
  expect(html).not.toContain('NOI DUNG CON E2E')

  // Kéo trang CON ra làm trang GỐC — thao tác này XOÁ quyền chứ không CẤP,
  // nên KHÔNG được hiện dialog xác nhận khi kéo vào cây (App.tsx handleMovePage:
  // dialog chỉ canh cú kéo VÀO, điều kiện đầu tiên đòi `parentId !== null`).
  const handleCon = rowCon.locator('[data-testid^="page-drag-handle-"]')
  const handleBox = await handleCon.boundingBox()
  const targetBox = await rowCha.boundingBox()
  if (handleBox === null || targetBox === null) {
    throw new Error('Không lấy được bounding box của handle/hàng đích để mô phỏng kéo-thả')
  }
  const startX = handleBox.x + handleBox.width / 2
  const startY = handleBox.y + handleBox.height / 2
  const targetY = targetBox.y + targetBox.height / 2
  // Kéo CON (dưới, depth 1) LÊN vị trí của CHA (trên, depth 0) — cùng cơ chế
  // đã khoá ở tree-dnd.spec.ts: arrayMove đặt phần tử đang kéo vào VỊ TRÍ ĐẦU
  // TIÊN của mảng reordered → `prev` (projectDrop.ts) là undefined → maxDepth
  // = 0 → depth bị kẹp về 0 BẤT KỂ offsetX ngang. Lệch trái không bắt buộc về
  // mặt thuật toán nhưng vẫn đưa vào cho khớp cảm giác "kéo ra khỏi cây".
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX - 4, startY - 4, { steps: 4 })
  await page.mouse.move(startX - 16, targetY, { steps: 8 })
  await page.mouse.move(startX - 16, targetY, { steps: 2 })
  await page.mouse.up()

  // Không dialog nào bật lên — kiểm NGAY sau khi thả (đồng bộ hoàn toàn,
  // không cần chờ mạng: `xacNhanKeo` chỉ được set trong nhánh `parentId !==
  // null` của handleMovePage, và ở đây parentId đích là null).
  await expect(page.getByTestId('confirm-public-move')).toHaveCount(0)
  await expect(rowCon).toHaveAttribute('data-depth', '0')

  // Khách tải lại: phải mất quyền đọc ngay khi server thấy bản ghi mới — vẫn
  // cùng debounce 2s ở trên nên vẫn cần poll, KHÔNG PHẢI vì có tầng cache nào
  // phải hết hạn (route `/p/:slug/:pageId` đọc thẳng Postgres mỗi request,
  // header `Cache-Control: no-store`).
  await expect(async () => {
    await trangKhach.goto(childUrl)
    await expect(trangKhach.getByTestId('public-not-found')).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20_000 })

  // Vỏ HTML: 404 và không còn dấu vết og:title — link đã rớt khỏi cây thì
  // không được có preview.
  const voSauKeo = await request.get(childUrl)
  expect(voSauKeo.status()).toBe(404)
  expect(await voSauKeo.text()).not.toContain('og:title')

  await khach.close()
})
