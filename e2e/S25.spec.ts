import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'
import { caiYtGia } from './lib/ytGia'
import { videoNgauNhien, taoTrangCoLongTieng } from './lib/trangLongTieng'

test('S25 dubbing demo công khai: admin ghim → khách chưa đăng nhập thấy thẻ, xem phụ đề, đổi giọng → bỏ ghim thì biến mất', async ({ browser, request, baseURL }) => {
  test.setTimeout(120_000)
  const base = baseURL!
  const adminCtx = await browser.newContext({ baseURL })
  // Fresh context: no `notion-test:sync` in localStorage, so the page is a true guest.
  const khachCtx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  let ghimId: string | null = null
  let auth: Record<string, string> = {}
  try {
    const key = await dangNhapAdmin(await adminCtx.newPage())
    auth = { authorization: `Bearer ${key}` }
    const videoId = videoNgauNhien()
    const tieuDe = `Demo S25 ${randomBytes(4).toString('hex')}`
    // 30 s rows: the fake player's clock is real time, so a short row would race the subtitle check.
    const pageId = await taoTrangCoLongTieng(request, base, key, videoId, tieuDe, 30_000)

    // Pin reads the persisted snapshot, which trails the live doc by a few seconds: retry until it lands.
    await expect.poll(async () => {
      const r = await request.post(`${base}/api/dubbing/ghim`, { headers: { ...auth, 'content-type': 'application/json' }, data: { pageId, videoId } })
      if (r.status() === 200) ghimId = (await r.json()).id as string
      return r.status()
    }, { timeout: 30_000 }).toBe(200)
    const id = ghimId!

    const khach = await khachCtx.newPage()
    const goiAgent: string[] = []
    khach.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/agent/')) goiAgent.push(r.url()) })
    await caiYtGia(khach)

    await khach.goto('/dubbing')
    await expect(khach.getByTestId('dub-dang-nhap')).toBeVisible({ timeout: 15_000 })
    const the = khach.locator(`[data-testid="dub-demo-the"][data-demo-id="${id}"]`)
    await expect(the).toContainText(tieuDe, { timeout: 15_000 })
    await the.locator('button').click()
    await expect(khach).toHaveURL(new RegExp(`[?&]demo=${id}`))
    await expect(khach.getByTestId('dub-xem-demo')).toBeVisible()

    const chip = khach.locator('[data-testid="dub-chip"][data-giong="alloy"]')
    const chipGoc = khach.getByTestId('dub-chip-goc')
    await expect(chip).toBeVisible({ timeout: 20_000 })
    await expect(khach.locator('[data-yt-gia]')).toHaveCount(1, { timeout: 15_000 })
    // Armed before the click: the chip starts the dub file fetch, and a 0-count check right after the
    // click would pass before the loading marker even appears.
    const dubFile = khach.waitForResponse((r) => new URL(r.url()).pathname.startsWith('/api/files/') && r.status() === 200, { timeout: 15_000 })
    await chip.click()
    await expect(chip).toHaveAttribute('aria-pressed', 'true')
    await dubFile
    await expect(khach.getByTestId('youtube-dang-tai-am')).toHaveCount(0, { timeout: 15_000 })
    await khach.evaluate(() => (window as unknown as { __ytGia: { phat: (i: number) => void } }).__ytGia.phat(0))
    await expect(khach.getByTestId('dub-phu-de-viet')).toContainText('Xin chào', { timeout: 15_000 })
    await chipGoc.click()
    await expect(chipGoc).toHaveAttribute('aria-pressed', 'true')
    await expect(chip).toHaveAttribute('aria-pressed', 'false')

    await expect(khach.locator('.bn-editor')).toHaveCount(0)
    expect(goiAgent).toEqual([])

    expect((await request.delete(`${base}/api/dubbing/ghim/${id}`, { headers: auth })).status()).toBe(200)
    ghimId = null

    await khach.goto(`/dubbing?demo=${id}`)
    await expect(khach.getByTestId('dub-demo-loi')).toHaveText('Video demo không còn.', { timeout: 15_000 })
    await khach.goto('/dubbing')
    await expect(khach.getByTestId('dub-dang-nhap')).toBeVisible({ timeout: 15_000 })
    await expect(khach.locator(`[data-demo-id="${id}"]`)).toHaveCount(0)
  } finally {
    // Unpin even when an assertion failed, so a persistent stack does not keep a stale demo.
    if (ghimId !== null) await request.delete(`${base}/api/dubbing/ghim/${ghimId}`, { headers: auth }).catch(() => undefined)
    await khachCtx.close()
    await adminCtx.close()
  }
})
