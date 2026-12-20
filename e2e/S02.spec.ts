import { test, expect } from '@playwright/test'
import { datKey, seedApiKey } from './lib/dangNhap'

test('S02 Tạo trang + gõ block, reload còn nguyên', async ({ browser }) => {
  const key = seedApiKey()
  const a = await (await browser.newContext()).newPage()
  await datKey(a, key, 'e2e-s02-a')
  await a.getByTestId('create-page-button').click()
  const editor = a.locator('[contenteditable="true"]').first()
  await editor.click()
  const cau = `S02 giữ được sau reload ${Date.now()}`
  await a.keyboard.type(cau)
  await expect(editor).toContainText(cau)
  await a.waitForTimeout(3000) // Hocuspocus persist debounce is 2 s (server/src/collab.ts)
  // A plain reload would read the page back from y-indexeddb in the SAME context
  // (src/collab/docManager.ts) and pass with the server dead. A fresh context has
  // no IndexedDB, so the text can only come back through the server — but ONLY if
  // context A is actually gone: while A's WebSocket stays open, Hocuspocus keeps
  // the Y.Doc live in RAM and would relay straight from there to a new context B,
  // which would pass even if Postgres never received the write. Close A's WHOLE
  // context (not just navigate away) so B's read can only be satisfied by what
  // was actually persisted.
  await a.context().close()
  const b = await (await browser.newContext()).newPage()
  await datKey(b, key, 'e2e-s02-b')
  await b.locator('.page-button', { hasText: 'Trang mới' }).last().click()
  await expect(b.locator('[contenteditable="true"]').first()).toContainText(cau, { timeout: 10_000 })
})
