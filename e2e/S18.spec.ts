import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin, dangNhapUser } from './lib/dangNhap'
import { datGiongLocalE2E, GIONG_LOCAL_E2E, NHAN_NHOM_LOCAL } from './lib/giongLocal'
import { wavThat } from './lib/wav'

const HET_LUOT = 'Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.'

// YouTube ids are 11 chars of [A-Za-z0-9_-]; a random one per run keeps the shared dub store from answering early.
const videoNgauNhien = () => randomBytes(8).toString('base64url').slice(0, 11)

type Task = { id: string; loai: string; pageId: string; duLieu: { giong?: string } }

// An ordinary user drives /dubbing alone; the admin key stands in for the dub-worker. The user's daily cap is 3
// dubs (phu_de is free): video 1 spends one, two more dubs posted with the user's key spend the rest, video 2 hits the cap.
test('S18 chế độ dubbing cho user thường: /dubbing → đăng nhập → phu_de rồi long_tieng do server tạo, trần ngày', async ({ page, browser, request, baseURL }) => {
  test.setTimeout(240_000)
  const loiConsole: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && (m.text().includes('[youtube]') || m.text().includes('[dubbing]'))) loiConsole.push(m.text()) })

  // Worker side: a separate context, because the user's tab must keep the user's key.
  const adminCtx = await browser.newContext({ baseURL })
  try {
    const key = await dangNhapAdmin(await adminCtx.newPage())
    const auth = { authorization: `Bearer ${key}` }
    const json = { ...auth, 'content-type': 'application/json' }
    // An ordinary user can dub only with a local voice (OpenAI is admin-only), so the stack needs some first.
    await datGiongLocalE2E(request, baseURL)

    await page.goto('/dubbing')
    await expect(page.getByTestId('dub-dang-nhap')).toBeVisible()
    await dangNhapUser(page, '/dubbing')
    await expect(page).toHaveURL(/\/dubbing(\?|$)/)
    await expect(page.getByTestId('dub-thanh')).toBeVisible()
    await expect(page.getByTestId('sidebar')).toHaveCount(0)
    await expect(page.getByTestId('dub-giong').locator(`optgroup[label="${NHAN_NHOM_LOCAL}"]`)).toHaveCount(1, { timeout: 15_000 })
    await expect(page.getByTestId('dub-giong').locator('optgroup')).toHaveCount(1)

    const guiVideo = async (videoId: string) => {
      await page.getByTestId('dub-url').fill(`https://youtu.be/${videoId}`)
      await page.getByTestId('dub-gui').click()
    }
    const videoId = videoNgauNhien()
    await expect(page.getByTestId('dub-url')).toBeVisible({ timeout: 15_000 })
    await guiVideo(videoId)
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
    const xinChao = `Xin chào ${randomBytes(6).toString('hex')}.`
    const bang = '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n'
      + `| 00:00.0–00:02.0 | Hello. | ${xinChao} |\n`
      + '| 00:02.0–00:04.0 | Bye. | Tạm biệt. |\n'
    expect((await request.post(`${baseURL}/api/agent/tasks/${phuDe!.id}/xong`, { headers: json, data: { markdown: bang } })).status()).toBe(200)

    // The server creates long_tieng by itself once /xong lands; no client posts it.
    let longTieng: Task | undefined
    await expect.poll(async () => (longTieng = await timTask('long_tieng')) !== undefined, { timeout: 15_000 }).toBe(true)
    const taskId = longTieng!.id
    expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/nhan`, { headers: auth })).status()).toBe(200)

    // The worker reads the user's subtitle table with the admin key: `?taskId=` reads the page as the task's owner.
    const doc = await request.get(`${baseURL}/api/agent/pages/${pageId}?taskId=${taskId}`, { headers: auth })
    expect(doc.status()).toBe(200)
    const { markdown } = (await doc.json()) as { markdown: string }
    expect(markdown).toContain(xinChao)
    expect(markdown).toContain('Tạm biệt.')

    // The sprite belongs to the task's owner (`?taskId=`); random first samples defeat the sha256 dedupe.
    const wav = wavThat(2000, 440)
    randomBytes(16).copy(wav, 44)
    const up = await request.post(`${baseURL}/api/files?taskId=${taskId}&name=${videoId}-s18.wav`, { headers: { ...auth, 'content-type': 'audio/wav' }, data: wav })
    expect(up.status()).toBe(201)
    const fileId = (await up.json()).id as string

    const manifest = {
      videoId, giong: longTieng!.duLieu.giong, taoLuc: new Date().toISOString(), phienBan: 2,
      files: [{ id: fileId, url: `/api/files/${fileId}`, ms: 2000 }],
      segments: [{ i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }],
    }
    expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/tien-do`, { headers: json, data: { manifest } })).status()).toBe(200)
    const dubtrack = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify(manifest) + '\n```\n'
    expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/xong`, { headers: json, data: { markdown: dubtrack } })).status()).toBe(200)

    // The chip of the task's voice proves the dubtrack reached the video screen.
    await expect(page.locator(`[data-testid="dub-chip"][data-giong="${longTieng!.duLieu.giong}"]`)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('dub-am-loi')).toHaveCount(0)

    // One of three daily dubs spent; the user's own key spends the other two on video 1 in other local voices...
    const keyUser = await page.evaluate(() => JSON.parse(localStorage.getItem('notion-test:sync') ?? '{}').apiKey as string)
    const giongKhac = GIONG_LOCAL_E2E.map((g) => g.id).filter((g) => g !== longTieng!.duLieu.giong).slice(0, 2)
    for (const giong of giongKhac) {
      const res = await request.post(`${baseURL}/api/agent/tasks`, {
        headers: { authorization: `Bearer ${keyUser}`, 'content-type': 'application/json' },
        data: { loai: 'long_tieng', pageId, duLieu: { videoId, giong } },
      })
      expect(res.status()).toBe(201)
    }

    // ...so the next video is refused with the cap sentence, already at its phu_de.
    await guiVideo(videoNgauNhien())
    await expect(page.getByRole('alert').filter({ hasText: HET_LUOT }).first()).toBeVisible({ timeout: 30_000 })
    expect(loiConsole).toEqual([])
  } finally {
    await adminCtx.close()
  }
})
