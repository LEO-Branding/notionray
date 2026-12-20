import { test, expect } from '@playwright/test'
import pg from 'pg'
import { createHash, randomBytes } from 'node:crypto'

// Seed một API key thẳng vào Postgres — cùng cách với two-tabs.spec.ts (bỏ
// qua luồng SSO, không cần thiết cho e2e kéo-thả sidebar).
const DB_URL = process.env.DATABASE_URL_TEST ?? 'postgres://postgres:test@localhost:5432/notion_test'

async function seedApiKey(): Promise<string> {
  const secret = randomBytes(32).toString('hex')
  const hash = createHash('sha256').update(secret).digest('hex')
  const pool = new pg.Pool({ connectionString: DB_URL })
  // Dọn sạch mọi Y.Doc còn sót từ lần chạy trước — xem two-tabs.spec.ts:14-21
  // để biết lý do BẮT BUỘC (không phải dọn dẹp thừa).
  await pool.query(`DELETE FROM documents WHERE name LIKE 'e2e/%'`)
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

test('kéo-thả sidebar: thả trang gốc A (trên) lệch phải xuống trang gốc B (dưới), A thành con của B', async ({
  page,
}) => {
  const apiKey = await seedApiKey()
  await openApp(page, apiKey, 'e2e-tree-dnd')

  // Hai trang gốc anh em — cùng độ sâu 0, cùng x layout (không thụt lề nào cả).
  // A tạo trước nên nằm TRÊN B trong danh sách (thứ tự theo `order` tăng dần).
  await page.getByTestId('create-page-button').click()
  await page.getByTestId('page-title-input').fill('Goc A')

  await page.getByTestId('create-page-button').click()
  await page.getByTestId('page-title-input').fill('Goc B')

  const rowA = page.locator('.page-item', { hasText: 'Goc A' })
  const rowB = page.locator('.page-item', { hasText: 'Goc B' })
  const handleA = rowA.locator('[data-testid^="page-drag-handle-"]')

  const handleBox = await handleA.boundingBox()
  const targetBox = await rowB.boundingBox()
  if (handleBox === null || targetBox === null) {
    throw new Error('Không lấy được bounding box của handle/hàng đích để mô phỏng kéo-thả')
  }

  const startX = handleBox.x + handleBox.width / 2
  const startY = handleBox.y + handleBox.height / 2
  const targetY = targetBox.y + targetBox.height / 2

  // PointerSensor của dnd-kit ở đây không có activationConstraint (xem
  // Sidebar.tsx `useSensor(PointerSensor)` không truyền option) nên kích hoạt
  // kéo ngay từ pointermove đầu tiên — nhưng vẫn cần nhiều bước move nhỏ để
  // React kịp cập nhật `dragOffsetX`/`over` qua onDragMove trước khi thả.
  // Lệch phải đúng một TREE_INDENT_PX (16px, xem Sidebar.tsx).
  //
  // QUAN TRỌNG: phải kéo trang NẰM TRÊN (A) xuống trang nằm dưới (B), không
  // phải ngược lại — đã xác minh bằng debug DOM giữa lúc kéo (translate3d
  // đúng +16px x, item hoán đổi) rồi soi lại `projectDrop`: khi kéo B (dưới)
  // lên A (trên), `arrayMove` đặt B lên VỊ TRÍ ĐẦU TIÊN của mảng reordered
  // (không còn hàng nào phía trên) → `prev` là undefined → maxDepth = 0 →
  // depth luôn bị kẹp về 0 (không thể làm con). Kéo A xuống B thì ngược lại:
  // reordered = [B, A], A ở vị trí có B ngay phía trước (prev = B, depth 0)
  // → maxDepth = 1, depth clamp về 1, cha tìm được là B. Khớp đúng cơ chế đã
  // khoá trong treeDnd.test.ts (case 'b lệch phải trên a2' cũng có dạng phần
  // tử kéo luôn kết thúc ở vị trí có phần tử khác đứng ngay trước nó).
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 4, startY + 4, { steps: 4 })
  await page.mouse.move(startX + 16, targetY, { steps: 8 })
  await page.mouse.move(startX + 16, targetY, { steps: 2 })
  await page.mouse.up()

  // A vẫn là trang active lúc kéo? Không — B được tạo SAU nên B mới là trang
  // active tại thời điểm kéo, kéo-thả không đổi active. B không phải hậu duệ
  // của chính A nên useExpandedPages không tự mở B dựa trên ancestor — nhưng
  // B giờ có con (A) nên toggle của B chuyển từ disabled sang bấm được; ta tự
  // bấm mở để xác nhận A hiển thị làm con.
  //
  // Vòng lặp bấm-rồi-kiểm-tra thay vì đọc `aria-expanded` một lần rồi bấm có
  // điều kiện: đo thực nghiệm (3 lần chạy liên tiếp) thấy đọc thuộc tính MỘT
  // LẦN ngay sau khi thả thỉnh thoảng trúng đúng khung hình transition CSS
  // của useSortable đang chạy dở (item vừa đổi cha, `style.transition` của
  // dnd-kit chưa settle) khiến bấm không khớp trạng thái DOM cuối — ~1/3 lần
  // chạy flaky khi chỉ bấm một lần có điều kiện. Poll tối đa 10 lần × 200ms.
  const toggleB = rowB.locator('[data-testid^="page-toggle-"]')
  await expect(toggleB).toBeEnabled()
  for (let attempt = 0; attempt < 10 && (await rowA.count()) === 0; attempt += 1) {
    if ((await toggleB.getAttribute('aria-expanded')) === 'false') await toggleB.click()
    await page.waitForTimeout(200)
  }
  await expect(rowA).toHaveAttribute('data-depth', '1')
})
