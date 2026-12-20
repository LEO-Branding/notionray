import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'

const PROMPT = 'Xin chào S11'
const FENCE = '```prompt\n' + JSON.stringify({ tieuDe: 'Thẻ S11', loai: 'chat', prompt: PROMPT, anh: '', anhMo: '', the: [], nguon: '' }) + '\n```\n'

test('S11 Kho prompt: nút Chép ghi clipboard, nút Gửi tới mở ChatGPT với ?q=', async ({ page, request, baseURL, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }

  const tao = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: `S11 ${Date.now()}`, markdown: FENCE } })
  expect(tao.status()).toBe(201)
  const { id: pageId } = await tao.json()

  await page.goto(`/?page=${pageId}`)
  await expect(page.getByTestId('prompt-block')).toBeVisible()
  await page.getByTestId('prompt-chep').click()
  await expect(page.getByTestId('prompt-chep')).toHaveText('Đã chép')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PROMPT)

  // The assertion is about the URL the card builds, not about chatgpt.com
  // being up: serve the popup locally so the run needs no public internet and
  // cannot race a real page load.
  await context.route('https://chatgpt.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '' }))
  const [popup] = await Promise.all([context.waitForEvent('page'), page.getByTestId('prompt-gui').click()])
  await popup.waitForLoadState('domcontentloaded')
  expect(popup.url().startsWith(`https://chatgpt.com/?q=${encodeURIComponent(PROMPT)}`)).toBe(true)
  await popup.close()
})
