import { test, expect } from '@playwright/test'
import { datKey, seedApiKey } from './lib/dangNhap'

test('S03 Sync CRDT giữa 2 tab (< 2 s mỗi chiều)', async ({ browser }) => {
  const key = seedApiKey()

  // EACH TAB GETS ITS OWN BrowserContext — required, not excess caution: two
  // pages sharing one context also share origin storage (localStorage AND
  // IndexedDB). With a shared context, the A->B direction could "pass" for
  // the wrong reason: tab B would read the state straight from its local
  // y-indexeddb (the same IndexedDB store as tab A) instead of actually
  // receiving it over the server's WebSocket relay. Separate contexts =
  // separate IndexedDB/localStorage stores, correctly simulating "two
  // different machines" — both directions are then FORCED through the server
  // to pass.
  const contextA = await browser.newContext()
  const contextB = await browser.newContext()

  const tabA = await contextA.newPage()
  await datKey(tabA, key, 'e2e-s03-a')
  await tabA.getByTestId('create-page-button').click()
  await tabA.locator('[contenteditable="true"]').click()
  await tabA.keyboard.type('xin chào realtime')

  const tabB = await contextB.newPage()
  await datKey(tabB, key, 'e2e-s03-b')
  // S02 runs before S03 in project `l4` (alphabetical order) and leaves
  // behind its own "Trang mới" — a new page's order = the current child
  // count (src/App.tsx:769), and the sidebar sorts by order then createdAt
  // (src/collab/workspace.ts:136), so S03's page always ends up AFTER it:
  // `.last()`.
  await tabB.locator('.page-button', { hasText: 'Trang mới' }).last().click()
  await expect(tabB.locator('[contenteditable="true"]')).toContainText('xin chào realtime', {
    timeout: 2000,
  })

  // Reverse direction: type in tab B, expect it in tab A
  await tabB.locator('[contenteditable="true"]').click()
  await tabB.keyboard.press('End')
  await tabB.keyboard.type(' — từ tab B')
  await expect(tabA.locator('[contenteditable="true"]')).toContainText('từ tab B', { timeout: 2000 })

  await contextA.close()
  await contextB.close()
})
