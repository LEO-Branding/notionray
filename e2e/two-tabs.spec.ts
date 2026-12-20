import { test, expect } from '@playwright/test'
import pg from 'pg'
import { createHash, randomBytes } from 'node:crypto'

// Seed một API key thẳng vào Postgres để 2 tab cùng xác thực (bỏ qua luồng
// SSO — không cần thiết cho smoke test realtime).
const DB_URL = process.env.DATABASE_URL_TEST ?? 'postgres://postgres:test@localhost:5432/notion_test'

test('gõ ở tab A hiện ở tab B trong < 2 giây (và ngược lại)', async ({ browser }) => {
  const secret = randomBytes(32).toString('hex')
  const hash = createHash('sha256').update(secret).digest('hex')
  const pool = new pg.Pool({ connectionString: DB_URL })
  // Dọn sạch mọi Y.Doc còn sót từ lần chạy trước (bảng `documents`, gồm cả
  // "workspace" lẫn từng "page:<id>") — BẮT BUỘC, không phải dọn dẹp thừa:
  // "workspace" là MỘT document DUY NHẤT dùng chung cho toàn bộ user, nên nếu
  // không xoá, mỗi lần `npm run e2e` chạy lại sẽ cộng dồn thêm một trang
  // "Trang mới" vào danh sách, khiến `.first()` bên dưới không còn trỏ đúng
  // trang tabA vừa tạo trong lần chạy HIỆN TẠI.
  // Tên tài liệu mang chủ sở hữu từ bản owner-scoping: `e2e/workspace`,
  // `e2e/page:<id>` (xem collab.ts). Xoá theo tiền tố cũng chính là kiểm tra
  // ngầm rằng client đã gửi lên đúng dạng tên đó.
  await pool.query(`DELETE FROM documents WHERE name LIKE 'e2e/%'`)
  await pool.query(
    `INSERT INTO api_keys (username, id, hash, label, created_at) VALUES ('e2e', 'e2etest1', $1, 'e2e', now())
     ON CONFLICT (username, id) DO UPDATE SET hash = EXCLUDED.hash`,
    [hash],
  )
  await pool.end()
  const apiKey = `nk:e2e:${secret}`

  // MỖI TAB MỘT BrowserContext RIÊNG — bắt buộc, không phải cẩn thận thừa:
  // 2 page cùng context chia sẻ chung origin storage (localStorage VÀ
  // IndexedDB). Nếu dùng chung context, chiều A->B có thể "pass giả" vì tab B
  // đọc thẳng state từ y-indexeddb cục bộ (cùng kho IndexedDB với tab A) thay
  // vì thực sự nhận qua WebSocket relay của server. Tách context = tách hẳn
  // kho IndexedDB/localStorage, mô phỏng đúng "2 máy khác nhau" — cả hai
  // chiều đều BUỘC phải đi qua server mới pass được.
  const contextA = await browser.newContext()
  const contextB = await browser.newContext()

  const tabA = await contextA.newPage()
  await tabA.goto('/')
  await tabA.evaluate(
    (v) => localStorage.setItem('notion-test:sync', v),
    JSON.stringify({ apiKey, deviceId: 'e2e-tab-a', deviceLabel: 'Tab A' }),
  )
  await tabA.reload()
  await tabA.getByTestId('create-page-button').click()
  await tabA.locator('[contenteditable="true"]').click()
  await tabA.keyboard.type('xin chào realtime')

  const tabB = await contextB.newPage()
  await tabB.goto('/')
  await tabB.evaluate(
    (v) => localStorage.setItem('notion-test:sync', v),
    JSON.stringify({ apiKey, deviceId: 'e2e-tab-b', deviceLabel: 'Tab B' }),
  )
  await tabB.reload()
  await tabB.locator('.page-button', { hasText: 'Trang mới' }).first().click()
  await expect(tabB.locator('[contenteditable="true"]')).toContainText('xin chào realtime', {
    timeout: 2000,
  })

  // Chiều ngược lại: gõ ở tab B, kỳ vọng hiện ở tab A
  await tabB.locator('[contenteditable="true"]').click()
  await tabB.keyboard.press('End')
  await tabB.keyboard.type(' — từ tab B')
  await expect(tabA.locator('[contenteditable="true"]')).toContainText('từ tab B', { timeout: 2000 })

  await contextA.close()
  await contextB.close()
})
