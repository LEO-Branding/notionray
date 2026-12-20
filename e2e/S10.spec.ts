import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'
import { wavThat } from './lib/wav'

const VIDEO = 'dQw4w9WgXcQ'
const FENCE = '```youtube\n' + JSON.stringify({ url: `https://youtu.be/${VIDEO}`, videoId: VIDEO }) + '\n```\n'
// Per-run token in the table: on a persistent stack the shared dub store
// would otherwise hand a page an earlier run's dubbing at POST, before `/nhan`.
const bangChoLuot = () => '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n'
  + `| 00:00.0–00:04.2 | Hello. | Xin chào ${randomBytes(6).toString('hex')}. |\n`
const manifest = (id: string) => '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
  videoId: VIDEO, giong: 'alloy', taoLuc: new Date().toISOString(),
  files: [{ id, url: `/api/files/${id}`, ms: 4200 }],
  segments: [{ i: 0, file: 0, offset: 0, dur: 4200, playStart: 0, playDur: 4200 }],
}) + '\n```\n'

test('S10 quản lý audio: thay khối cùng giọng, mồ côi, xoá, player 404', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }

  const tao = await request.post(`${baseURL}/api/agent/pages`, { headers: json, data: { title: `S10 ${Date.now()}`, markdown: FENCE + bangChoLuot() } })
  expect(tao.status()).toBe(201)
  const { id: pageId } = await tao.json()

  // Two fake sprites with distinct bytes (dedupe must not merge them) large
  // enough (~0.2 MB) that the quota bar's 1-decimal MB display actually moves
  // after deleting one — a few bytes round to "0 MB" both before and after.
  // The header carries `k` + random bytes (not a timestamp — on the
  // persistent stack the same admin owner is reused across runs, and two
  // runs close enough in time produced a `Date.now() % 251` collision that
  // made sha256 dedupe return `200 trung` instead of the asserted `201`).
  const taiFile = async (k: number) => {
    const dau = Buffer.concat([Buffer.from([k]), randomBytes(8)])
    const data = Buffer.concat([dau, Buffer.alloc(220_000 - dau.length, k)])
    const res = await request.post(`${baseURL}/api/files?name=${VIDEO}-${k}.m4a`, { headers: { ...auth, 'content-type': 'audio/mp4' }, data })
    expect(res.status()).toBe(201)
    return (await res.json()).id as string
  }
  const f1 = await taiFile(1)
  const f2 = await taiFile(2)

  const longTieng = async (fileId: string) => {
    const t = await request.post(`${baseURL}/api/agent/tasks`, { headers: json, data: { loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: VIDEO, giong: 'alloy' } } })
    expect(t.status()).toBe(201)
    const { id } = await t.json()
    expect((await request.post(`${baseURL}/api/agent/tasks/${id}/nhan`, { headers: auth })).status()).toBe(200)
    expect((await request.post(`${baseURL}/api/agent/tasks/${id}/xong`, { headers: json, data: { markdown: manifest(fileId) } })).status()).toBe(200)
  }
  await longTieng(f1)
  await longTieng(f2)

  const md = (await (await request.get(`${baseURL}/api/agent/pages/${pageId}`, { headers: auth })).json()).markdown as string
  expect(md.match(/```dubtrack/g)).toHaveLength(1)
  expect(md).toContain(`/api/files/${f2}`)
  expect(md).not.toContain(`/api/files/${f1}`)

  // Orphan visible immediately in the manager (computed in GET, no GC needed).
  // `SyncSection` lives inside the collapsed `SidebarTool` popover — open it first.
  await page.goto('/')
  await page.getByTestId('sidebar-tool-sync').click()
  await page.getByTestId('sync-manage-audio-button').click()
  await expect(page.getByTestId(`audio-row-${f1}`)).toContainText('Mồ côi')
  await expect(page.getByTestId(`audio-row-${f2}`)).toContainText('Đang dùng')
  const quotaTruoc = await page.getByTestId('audio-quota-owner').textContent()

  await page.getByTestId(`audio-check-${f2}`).click()
  await page.getByTestId('audio-xoa-da-chon').click()
  await expect(page.getByTestId('audio-xoa-xac-nhan')).toContainText('1 trang đang dùng')
  await page.getByTestId('audio-xoa-xac-nhan').click()
  await expect(page.getByTestId(`audio-row-${f2}`)).toHaveCount(0)
  expect(await page.getByTestId('audio-quota-owner').textContent()).not.toBe(quotaTruoc)
  expect((await request.get(`${baseURL}/api/files/${f2}`)).status()).toBe(404)

  // Player: toggle on → fetch 404 → deleted message. The toggle is disabled until
  // the YouTube iframe reports onReady; on a stack without internet this step
  // cannot run — see the scenario note.
  await page.goto(`/?page=${pageId}`)
  const toggle = page.getByTestId('youtube-nghe-long-tieng')
  await expect(toggle).toBeEnabled({ timeout: 20_000 })
  await toggle.click()
  await expect(page.getByTestId('youtube-am-loi')).toHaveText('Audio đã bị xoá — bấm Lồng tiếng để tạo lại')
})

// The happy path of a real dub — a worker-shaped manifest whose
// `segments[].i` counts VALID rows of the LAST table (the junk row is skipped),
// a sprite that actually decodes, then the Player toggle loads it without error.
test('S10 lồng tiếng thật: manifest của worker qua /xong → toggle nạp và giải mã âm, không lỗi', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }

  // Per-run token, same reason as `bangChoLuot`.
  const bang = '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n'
    + `| 00:00.0–00:02.0 | Hello. | Xin chào ${randomBytes(6).toString('hex')}. |\n`
    + '| không phải mốc | junk | rác |\n'
    + '| 00:02.0–00:04.0 | Bye. | Tạm biệt. |\n'
  const tao = await request.post(`${baseURL}/api/agent/pages`, { headers: json, data: { title: `S10 thật ${Date.now()}`, markdown: FENCE + bang } })
  expect(tao.status()).toBe(201)
  const { id: pageId } = await tao.json()

  // Random first samples per run: sha256 dedupe would otherwise answer
  // `200 trung` with a sprite an earlier run already owns (or deleted).
  const wav = wavThat(4000, 440)
  randomBytes(16).copy(wav, 44)
  const up = await request.post(`${baseURL}/api/files?name=${VIDEO}-that.wav`, { headers: { ...auth, 'content-type': 'audio/wav' }, data: wav })
  expect(up.status()).toBe(201)
  const fileId = (await up.json()).id as string

  const dubtrack = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
    videoId: VIDEO, giong: 'alloy', taoLuc: new Date().toISOString(),
    files: [{ id: fileId, url: `/api/files/${fileId}`, ms: 4000 }],
    segments: [
      { i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 },
      { i: 1, file: 0, offset: 2000, dur: 2000, playStart: 2000, playDur: 2000 },
    ],
  }) + '\n```\n'
  const t = await request.post(`${baseURL}/api/agent/tasks`, { headers: json, data: { loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: VIDEO, giong: 'alloy' } } })
  expect(t.status()).toBe(201)
  const { id: taskId } = await t.json()
  expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/nhan`, { headers: auth })).status()).toBe(200)
  expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/xong`, { headers: json, data: { markdown: dubtrack } })).status()).toBe(200)

  const md = (await (await request.get(`${baseURL}/api/agent/pages/${pageId}`, { headers: auth })).json()).markdown as string
  expect(md.match(/```dubtrack/g)).toHaveLength(1)
  expect(md.indexOf('```dubtrack')).toBeGreaterThan(md.indexOf('Tạm biệt.'))

  const loiConsole: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('[youtube]')) loiConsole.push(m.text()) })
  await page.goto(`/?page=${pageId}`)
  const toggle = page.getByTestId('youtube-nghe-long-tieng')
  await expect(toggle).toBeEnabled({ timeout: 20_000 })
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(page.getByTestId('youtube-dang-tai-am')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByTestId('youtube-am-loi')).toHaveCount(0)
  await expect(toggle).toBeChecked()
  expect(loiConsole).toEqual([])
})
