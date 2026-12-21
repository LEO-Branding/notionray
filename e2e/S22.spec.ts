import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin, dangNhapUser } from './lib/dangNhap'
import { caiYtGia } from './lib/ytGia'
import { videoNgauNhien } from './lib/trangLongTieng'
import { datGiongLocalE2E } from './lib/giongLocal'
import { wavThat } from './lib/wav'

type Task = { id: string; loai: string; pageId: string; duLieu: { giong?: string } }

// The server, not a client, creates the long_tieng after phu_de's /xong: the user's tab is closed before /xong.
test('S22 thêm và nối chuỗi: dán link → phu_de → server tạo long_tieng khi không có client → mở lại thấy chip giọng và phụ đề', async ({ page, browser, request, baseURL }) => {
  test.setTimeout(240_000)
  const loiConsole: string[] = []
  const nghe = (p: typeof page) => p.on('console', (m) => { if (m.type() === 'error' && (m.text().includes('[youtube]') || m.text().includes('[dubbing]'))) loiConsole.push(m.text()) })
  nghe(page)
  await caiYtGia(page)
  await page.setViewportSize({ width: 1440, height: 900 })

  const adminCtx = await browser.newContext({ baseURL })
  try {
    const key = await dangNhapAdmin(await adminCtx.newPage())
    const auth = { authorization: `Bearer ${key}` }
    const json = { ...auth, 'content-type': 'application/json' }
    await datGiongLocalE2E(request, baseURL)

    await page.goto('/dubbing')
    await dangNhapUser(page, '/dubbing')
    await expect(page.getByTestId('dub-url')).toBeVisible({ timeout: 15_000 })
    const selGiong = page.getByTestId('dub-giong')
    await expect(selGiong).not.toHaveValue('')
    const giongMacDinh = await selGiong.inputValue()
    const videoId = videoNgauNhien()
    await page.getByTestId('dub-url').fill(`https://youtu.be/${videoId}`)
    await page.getByTestId('dub-gui').click()
    await page.waitForURL(/[?&]v=/)
    const pageId = new URL(page.url()).searchParams.get('v')!

    // Scoped by pageId: the admin sees every owner's pending tasks, and a persistent stack keeps old ones.
    const timTask = async (loai: string) => {
      const cho = await (await request.get(`${baseURL}/api/agent/tasks?trangThai=cho`, { headers: auth })).json()
      return (cho.tasks as Task[]).find((t) => t.loai === loai && t.pageId === pageId)
    }

    let phuDe: Task | undefined
    await expect.poll(async () => (phuDe = await timTask('phu_de')) !== undefined, { timeout: 30_000 }).toBe(true)
    expect((await request.post(`${baseURL}/api/agent/tasks/${phuDe!.id}/nhan`, { headers: auth })).status()).toBe(200)

    const ctxUser = page.context()
    await page.close()

    // 30 s rows: the fake player's clock is real time, so a short row would race the subtitle check on a slow runner.
    const bang = '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n'
      + `| 00:00.0–00:30.0 | Hello. | Xin chào ${randomBytes(6).toString('hex')}. |\n`
      + '| 00:30.0–01:00.0 | Bye. | Tạm biệt. |\n'
    expect((await request.post(`${baseURL}/api/agent/tasks/${phuDe!.id}/xong`, { headers: json, data: { markdown: bang } })).status()).toBe(200)

    let longTieng: Task | undefined
    await expect.poll(async () => (longTieng = await timTask('long_tieng')) !== undefined, { timeout: 30_000 }).toBe(true)
    const giong = longTieng!.duLieu.giong!
    expect(giong).toBe(giongMacDinh)
    const taskId = longTieng!.id
    expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/nhan`, { headers: auth })).status()).toBe(200)

    // The sprite belongs to the task's owner (`?taskId=`); random first samples defeat the sha256 dedupe.
    const wav = wavThat(4000, 440)
    randomBytes(16).copy(wav, 44)
    const up = await request.post(`${baseURL}/api/files?taskId=${taskId}&name=${videoId}-s22.wav`, { headers: { ...auth, 'content-type': 'audio/wav' }, data: wav })
    expect(up.status()).toBe(201)
    const fileId = (await up.json()).id as string
    const manifest = {
      videoId, giong, taoLuc: new Date().toISOString(), phienBan: 2,
      files: [{ id: fileId, url: `/api/files/${fileId}`, ms: 4000 }],
      segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }],
    }
    expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/tien-do`, { headers: json, data: { manifest } })).status()).toBe(200)
    const dubtrack = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify(manifest) + '\n```\n'
    expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/xong`, { headers: json, data: { markdown: dubtrack } })).status()).toBe(200)

    // A fresh page in the user's context: the key is still in localStorage.
    const moi = await ctxUser.newPage()
    nghe(moi)
    await caiYtGia(moi)
    await moi.goto(`/dubbing?v=${pageId}`)
    const chip = moi.locator(`[data-testid="dub-chip"][data-giong="${giong}"]`)
    await expect(chip).toBeVisible({ timeout: 30_000 })
    await expect(moi.getByTestId('dub-am-loi')).toHaveCount(0)
    // The player and its fake must exist before the tap, or the voice switch has nothing to act on.
    await expect(moi.getByTestId('youtube-iframe')).toBeVisible({ timeout: 20_000 })
    await expect(moi.locator('[data-yt-gia]')).toHaveCount(1, { timeout: 15_000 })
    await chip.click()
    await expect(chip).toHaveAttribute('aria-pressed', 'true')
    await expect(moi.getByTestId('youtube-dang-tai-am')).toHaveCount(0, { timeout: 15_000 })
    // The fake player is built lazily; `phat(0)` indexes the first one and throws before it exists.
    await expect(moi.locator('[data-yt-gia]')).toHaveCount(1, { timeout: 15_000 })
    await moi.evaluate(() => (window as unknown as { __ytGia: { phat: (i: number) => void } }).__ytGia.phat(0))
    await expect(moi.getByTestId('dub-phu-de-viet')).toContainText('Xin chào', { timeout: 15_000 })
    await expect(moi.locator('.bn-editor')).toHaveCount(0)
    expect(loiConsole).toEqual([])
  } finally {
    await adminCtx.close()
  }
})
