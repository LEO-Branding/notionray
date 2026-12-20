import { test, expect } from '@playwright/test'
import pg from 'pg'
import { createHash, randomBytes } from 'node:crypto'

// Seed một API key thẳng vào Postgres — cùng cách với two-tabs.spec.ts (bỏ
// qua luồng SSO, không cần thiết cho e2e drawer di động).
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

// Drawer đóng bằng translateX thuần vẫn nằm trong DOM
// và mọi nút bên trong vẫn Tab tới được — người dùng bàn phím rơi vào một loạt
// nút vô hình ngoài màn hình. Drawer đóng phải ẩn THẬT (visibility).
test('mobile: drawer đóng ẩn hẳn — không còn nút vô hình nhận focus', async ({ page }) => {
  const apiKey = await seedApiKey()
  await openApp(page, apiKey, 'e2e-mobile-focus')

  await expect(page.getByTestId('sidebar')).toBeHidden()

  await page.getByTestId('mobile-menu-button').click()
  await expect(page.getByTestId('sidebar')).toBeVisible()

  await page.getByTestId('mobile-close-button').click()
  await expect(page.getByTestId('sidebar')).toBeHidden()
})

test('mobile: sidebar là drawer — ☰ mở, chọn trang đóng, editor dùng được', async ({ page }) => {
  const apiKey = await seedApiKey()
  await openApp(page, apiKey, 'e2e-mobile')

  // Dưới 768px sidebar off-canvas: nút tạo trang trong sidebar không thấy được
  await expect(page.getByTestId('create-page-button')).not.toBeInViewport()

  await page.getByTestId('mobile-menu-button').click()
  await expect(page.getByTestId('create-page-button')).toBeInViewport()

  await page.getByTestId('create-page-button').click()
  // handleCreatePage gọi setMobileSidebarOpen(false) sau khi trang mới thành
  // active — drawer tự đóng, không cần bấm backdrop.
  await expect(page.getByTestId('sidebar-backdrop')).not.toBeVisible()

  await expect(page.getByTestId('page-title-input')).toBeVisible()
  await page.locator('[contenteditable="true"]').click()
  await page.keyboard.type('gõ trên điện thoại')
  await expect(page.locator('[contenteditable="true"]')).toContainText('gõ trên điện thoại')
})
