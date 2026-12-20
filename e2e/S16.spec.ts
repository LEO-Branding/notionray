import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'

const VIDEO = 'dQw4w9WgXcQ'
const FENCE = '```youtube\n' + JSON.stringify({ url: `https://youtu.be/${VIDEO}`, videoId: VIDEO }) + '\n```\n'
const BANG =
  '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n' +
  '| 00:00.0–00:02.0 | One. | Một. |\n' +
  '| 00:02.0–00:04.0 | Two. | Hai. |\n' +
  '| 00:04.0–00:06.0 | Three. | Ba. |\n'
// The audio file id is random and never uploaded: the overlay must keep timeline and list working when the audio 404s.
const manifest = (id: string) => '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
  videoId: VIDEO, giong: 'alloy', taoLuc: new Date().toISOString(),
  files: [{ id, url: `/api/files/${id}`, ms: 6000 }],
  segments: [
    { i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000, batDauMs: 0 },
    { i: 1, file: 0, offset: 2000, dur: 2640, playStart: 2000, playDur: 2000, batDauMs: 2000, heSo: 1.32 },
    { i: 2, file: 0, offset: 4640, dur: 1360, playStart: 4800, playDur: 1360, batDauMs: 4000 },
  ],
}) + '\n```\n'

test('S16 duyệt lồng tiếng: mở lớp phủ từ block, thấy vạch cảnh báo, đánh dấu câu, reload còn dấu', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}` }
  const ma = randomBytes(6).toString('hex')

  const res = await request.post(`${baseURL}/api/agent/pages`, {
    headers: { ...auth, 'content-type': 'application/json' },
    data: { title: `S16 ${ma} ${Date.now()}`, markdown: FENCE + BANG + manifest(randomBytes(16).toString('hex')) },
  })
  expect(res.status()).toBe(201)
  const pageId = (await res.json()).id as string

  await page.goto(`/?page=${pageId}`)
  const nutDuyet = page.getByTestId('youtube-duyet')
  await expect(nutDuyet).toBeVisible({ timeout: 20_000 })
  await nutDuyet.click()

  const duyet = page.getByTestId('duyet')
  await expect(duyet).toBeVisible()
  await expect(page).toHaveURL(/[?&]duyet=/)

  const vach = page.getByTestId('vach-canh-bao')
  await expect(vach.and(page.locator('[data-loai="tang_toc"]'))).toHaveCount(1)
  await expect(vach.and(page.locator('[data-loai="day_lui"]'))).toHaveCount(1)
  await expect(page.getByTestId('nhan-he-so')).toHaveText('×1.32')
  await expect(page.getByTestId('nhan-lui')).toHaveText('+0.8 s')

  // Ctrl+K must not open search over the overlay: the two focus guards would freeze the tab.
  await page.keyboard.press('Control+k')
  await expect(page.getByTestId('search-overlay')).toHaveCount(0)
  await expect(duyet).toBeVisible()

  // The overlay is restored from the URL after a reload.
  await page.reload()
  await expect(page.getByTestId('duyet')).toBeVisible({ timeout: 20_000 })

  const o = page.getByTestId('o-can-sua').nth(1)
  await o.click()
  await expect(o).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('duyet')).toHaveCount(0)
  await expect(page.getByTestId('youtube-can-sua')).toHaveText('1 câu cần sửa')

  // The editor syncs with a ~2 s debounce: reload only once the server holds the mark.
  await expect.poll(async () => {
    const r = await request.get(`${baseURL}/api/agent/pages/${pageId}`, { headers: auth })
    return ((await r.json()).markdown as string).includes('canSua')
  }, { timeout: 20_000 }).toBe(true)

  await page.reload()
  await expect(page.getByTestId('youtube-can-sua')).toHaveText('1 câu cần sửa', { timeout: 20_000 })
})
