import { test, expect } from '@playwright/test'
import pg from 'pg'
import { createHash, randomBytes } from 'node:crypto'

// Seed một API key thẳng vào Postgres — cùng cách với two-tabs.spec.ts (bỏ
// qua luồng SSO, không cần thiết cho e2e link @trang).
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

test('link @trang: gõ @ chọn trang Đích trong nội dung trang Nguồn, click link nhảy sang Đích', async ({
  page,
}) => {
  const apiKey = await seedApiKey()
  await openApp(page, apiKey, 'e2e-pagelink')

  // Trang đích để link tới
  await page.getByTestId('create-page-button').click()
  await page.getByTestId('page-title-input').fill('Đích')

  // Trang nguồn — nơi gõ @ trong nội dung
  await page.getByTestId('create-page-button').click()
  await page.getByTestId('page-title-input').fill('Nguồn')

  const editorEl = page.locator('[contenteditable="true"]')
  await editorEl.click()
  // Gõ @ rồi không gõ thêm ký tự lọc — SuggestionMenuController trigger '@'
  // trả về mọi trang (tối đa 10) khi query rỗng, "Đích" đã có mặt trong đó.
  await page.keyboard.type('@')
  const menuItem = page.locator('.bn-suggestion-menu-item', { hasText: 'Đích' })
  await expect(menuItem).toBeVisible()
  await menuItem.click()

  // Node lưu chỉ pageId, title đọc động qua bridge — render thành button
  // trong chính nội dung editor (không phải sidebar), scope trong editorEl để
  // không lẫn với nút "Đích" ở sidebar/breadcrumb cùng tên.
  const link = editorEl.getByRole('button', { name: 'Đích' })
  await expect(link).toBeVisible()

  await link.click()
  await expect(page.getByTestId('page-title-input')).toHaveValue('Đích')
})
