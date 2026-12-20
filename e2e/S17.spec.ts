import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'
import { wavThat } from './lib/wav'

const VIDEO = 'dQw4w9WgXcQ'
const FENCE = '```youtube\n' + JSON.stringify({ url: `https://youtu.be/${VIDEO}`, videoId: VIDEO }) + '\n```\n'

// Progressive dub: a partial manifest posted to `/tien-do` while the task is
// `dang_chay` enables the toggle, and the final `/xong` does not interrupt playback.
test('S17 lồng tiếng từng phần: tien-do bật nút nghe, /xong không ngắt', async ({ page, request, baseURL }) => {
  test.setTimeout(120_000)
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }

  // Per-run token: the shared dub store on a persistent stack would otherwise
  // answer the task at POST with an earlier run's dubbing, before `/nhan`.
  const bang = '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n'
    + `| 00:00.0–00:02.0 | Hello. | Xin chào ${randomBytes(6).toString('hex')}. |\n`
    + '| 00:02.0–00:04.0 | Bye. | Tạm biệt. |\n'
  const tao = await request.post(`${baseURL}/api/agent/pages`, { headers: json, data: { title: `S17 ${Date.now()}`, markdown: FENCE + bang } })
  expect(tao.status()).toBe(201)
  const { id: pageId } = await tao.json()

  // Random first samples: sha256 dedupe would otherwise reuse an earlier run's file.
  const taiSprite = async (tanSo: number) => {
    const wav = wavThat(2000, tanSo)
    randomBytes(16).copy(wav, 44)
    const up = await request.post(`${baseURL}/api/files?name=${VIDEO}-s17-${tanSo}.wav`, { headers: { ...auth, 'content-type': 'audio/wav' }, data: wav })
    expect(up.status()).toBe(201)
    return (await up.json()).id as string
  }
  const f1 = await taiSprite(440)
  const f2 = await taiSprite(660)

  const taoLuc = new Date().toISOString()
  const file = (id: string) => ({ id, url: `/api/files/${id}`, ms: 2000 })
  const seg1 = { i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 }
  const seg2 = { i: 1, file: 1, offset: 0, dur: 2000, playStart: 2000, playDur: 2000 }
  const manifest = (day: boolean) => ({
    videoId: VIDEO, giong: 'alloy', taoLuc, phienBan: 2,
    files: day ? [file(f1), file(f2)] : [file(f1)],
    segments: day ? [seg1, seg2] : [seg1],
  })

  const loiConsole: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('[youtube]')) loiConsole.push(m.text()) })
  await page.goto(`/?page=${pageId}`)
  await expect(page.locator('[data-testid="youtube-iframe"] iframe')).toBeVisible()

  // The block only polls a task it started itself (`chayTask`), so the dub is started from the UI.
  await page.getByTestId('youtube-giong').selectOption('alloy')
  await expect(page.getByTestId('youtube-long-tieng')).toBeEnabled({ timeout: 15_000 })
  await page.getByTestId('youtube-long-tieng').click()
  await expect(page.getByTestId('youtube-chip')).toBeVisible()

  // Scoped by pageId: `notion-review-admin` is reused across runs on a persistent stack (see S09).
  const cho = await (await request.get(`${baseURL}/api/agent/tasks?trangThai=cho`, { headers: auth })).json()
  const task = cho.tasks.find((x: { loai: string; pageId: string }) => x.loai === 'long_tieng' && x.pageId === pageId)
  expect(task).toMatchObject({ pageId, duLieu: { videoId: VIDEO, giong: 'alloy' } })
  const taskId = task.id as string
  expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/nhan`, { headers: auth })).status()).toBe(200)
  const tienDo = (day: boolean) =>
    request.post(`${baseURL}/api/agent/tasks/${taskId}/tien-do`, { headers: json, data: { manifest: manifest(day) } })
  expect((await tienDo(false)).status()).toBe(200)

  const toggle = page.getByTestId('youtube-nghe-long-tieng')
  const nhan = page.locator('label.youtube-nghe', { has: toggle })
  // The client polls the task every 5 s and the toggle waits for the iframe's onReady.
  await expect(toggle).toBeEnabled({ timeout: 30_000 })
  await expect(nhan).toContainText('đang sinh…', { timeout: 30_000 })
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(page.getByTestId('youtube-dang-tai-am')).toHaveCount(0, { timeout: 15_000 })

  expect((await tienDo(true)).status()).toBe(200)
  // The appended segment reached the player while still partial (X/Y counts sentences).
  await expect(nhan).toContainText(/2\/\d+ câu/, { timeout: 30_000 })
  const dubtrack = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify(manifest(true)) + '\n```\n'
  expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/xong`, { headers: json, data: { markdown: dubtrack } })).status()).toBe(200)

  const md = (await (await request.get(`${baseURL}/api/agent/pages/${pageId}`, { headers: auth })).json()).markdown as string
  expect(md.match(/```dubtrack/g)).toHaveLength(1)

  // The label drops `đang sinh…` only once the poll saw the final manifest.
  await expect(nhan).not.toContainText('đang sinh…', { timeout: 30_000 })
  // Hold for one more poll cycle: the final swap must not uncheck the toggle or raise an error.
  await page.waitForTimeout(5_500)
  await expect(toggle).toBeChecked()
  await expect(page.getByTestId('youtube-am-loi')).toHaveCount(0)
  expect(loiConsole).toEqual([])
})
