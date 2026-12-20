import { test, expect } from '@playwright/test'
import pg from 'pg'
import { createHash, randomBytes } from 'node:crypto'

// Seed một API key thẳng vào Postgres — cùng cách với two-tabs.spec.ts (bỏ
// qua luồng SSO, không cần thiết cho e2e cây trang/thùng rác).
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

test('tạo trang con, breadcrumb dẫn về cha, xoá cha vào thùng rác cả nhánh rồi khôi phục', async ({ page }) => {
  const apiKey = await seedApiKey()
  await openApp(page, apiKey, 'e2e-nested')

  // Tạo trang cha, đặt tên
  await page.getByTestId('create-page-button').click()
  await page.getByTestId('page-title-input').fill('Cha')

  // Tạo trang con từ nút + của item cha
  const parentItem = page.locator('.page-item', { hasText: 'Cha' })
  await parentItem.locator('[data-testid^="create-child-button-"]').click()
  await page.getByTestId('page-title-input').fill('Con')

  // Breadcrumb của trang con hiện "Cha", bấm để nhảy về cha
  await expect(page.getByTestId('breadcrumb')).toContainText('Cha')
  await page.getByTestId('breadcrumb').getByRole('button', { name: 'Cha' }).click()
  await expect(page.getByTestId('page-title-input')).toHaveValue('Cha')

  // Xoá cha → cả nhánh vào thùng rác
  await page.locator('.page-item', { hasText: 'Cha' }).locator('[data-testid^="delete-page-button-"]').click()
  await expect(page.getByTestId('open-trash-button')).toContainText('(2)')

  // Mở thùng rác: chỉ hiện gốc nhánh, khôi phục trả cả hai trang về
  await page.getByTestId('open-trash-button').click()
  await expect(page.getByTestId('trash-overlay')).toContainText('1 trang con')
  await page.getByRole('button', { name: 'Khôi phục Cha' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.page-item', { hasText: 'Cha' })).toBeVisible()
  // Mở nhánh cha để thấy con — "Cha" có thể ĐÃ mở sẵn (useExpandedPages tự
  // mở tổ tiên khi "Con" từng active ở bước tạo trang con phía trên, và
  // trạng thái này lưu localStorage nên sống sót qua thao tác xoá/khôi
  // phục), nên chỉ bấm toggle khi đang thu gọn — bấm bừa sẽ đóng nhánh lại.
  const toggle = page.locator('[data-testid^="page-toggle-"]').first()
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  await expect(page.locator('.page-item', { hasText: 'Con' })).toBeVisible()
})
