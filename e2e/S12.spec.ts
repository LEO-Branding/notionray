import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'

function fenceThe(tieuDe: string, prompt: string, the: string[]): string {
  return '```prompt\n' + JSON.stringify({ tieuDe, loai: 'anh', prompt, anh: '', anhMo: '', the, nguon: '' }) + '\n```\n'
}

const FENCE =
  '```promptluoi\n{"tieuDe":"Kho S12"}\n```\n\n' +
  fenceThe('Logo một', 'prompt logo một S12', ['batch-logo']) + '\n' +
  fenceThe('Logo hai', 'prompt logo hai S12', ['batch-logo']) + '\n' +
  fenceThe('Ảnh ba', 'prompt ảnh ba S12', ['generate'])

test('S12 Lưới kho prompt: bật lưới trong editor, tab lọc thẻ, thẻ rời bị ẩn', async ({ page, request, baseURL, browser }) => {
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }

  const tao = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: `S12 ${Date.now()}`, markdown: FENCE } })
  expect(tao.status()).toBe(201)
  const { id: pageId } = await tao.json()

  await page.goto(`/?page=${pageId}`)
  await expect(page.getByTestId('prompt-luoi')).toBeVisible()

  // In the editor the cards stay inline until the owner switches the grid on.
  await expect(page.getByTestId('prompt-block')).toHaveCount(3)
  await expect(page.getByTestId(/^prompt-o-/)).toHaveCount(0)
  await page.getByTestId('prompt-luoi-bat').click()

  // Every card is drawn by the grid, so no card draws itself.
  await expect(page.getByTestId(/^prompt-o-/)).toHaveCount(3)
  await expect(page.getByTestId('prompt-block')).toHaveCount(0)
  await expect(page.getByTestId('prompt-luoi-tab-batch-logo')).toHaveText(/Logo\s*2/)

  await page.getByTestId('prompt-luoi-tab-batch-logo').click()
  await expect(page.getByTestId(/^prompt-o-/)).toHaveCount(2)

  await page.getByTestId(/^prompt-o-/).first().click()
  await expect(page.getByTestId('prompt-chitiet')).toBeVisible()
  await expect(page.getByTestId('prompt-chitiet-prompt')).toHaveValue('prompt logo một S12')

  // Public page: the grid is always on (read-only) — no toggle, no loose cards.
  const congKhai = await request.post(`${baseURL}/api/public`, { headers: auth, data: { pageId, title: `S12 public ${Date.now()}` } })
  expect(congKhai.ok()).toBe(true)
  const { slug } = await congKhai.json()
  const doc = await request.get(`${baseURL}/api/public/doc/${slug}`)
  expect(doc.status()).toBe(200)

  // A clean anonymous context: the selected tab is remembered per block id in
  // localStorage, and the editor part above left "batch-logo" selected.
  const khach = await browser.newContext()
  try {
    const pub = await khach.newPage()
    await pub.goto(`${baseURL}/p/${slug}`)
    await expect(pub.getByTestId('prompt-luoi')).toBeVisible({ timeout: 15_000 })
    await expect(pub.getByTestId(/^prompt-o-/)).toHaveCount(3)
    await expect(pub.getByTestId('prompt-block')).toHaveCount(0)
    await expect(pub.getByTestId('prompt-luoi-bat')).toHaveCount(0)
    await pub.getByTestId('prompt-luoi-tab-generate').click()
    await expect(pub.getByTestId(/^prompt-o-/)).toHaveCount(1)
  } finally {
    await khach.close()
  }
})
