import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'

const VIDEO = 'dQw4w9WgXcQ'
const FENCE = '```youtube\n' + JSON.stringify({ url: `https://youtu.be/${VIDEO}`, videoId: VIDEO }) + '\n```\n'
const bang = (viet: string) =>
  '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n' + `| 00:00.0–00:04.2 | Hello. | ${viet} |\n`
const manifest = (id: string) => '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
  // The store reuses only current-pipeline dubs (`PHIEN_BAN_DUNG_LAI`, server/src/agentTasks.ts).
  videoId: VIDEO, giong: 'alloy', taoLuc: new Date().toISOString(), phienBan: 3,
  files: [{ id, url: `/api/files/${id}`, ms: 4200 }],
  segments: [{ i: 0, file: 0, offset: 0, dur: 4200, playStart: 0, playDur: 4200, batDauMs: 0 }],
}) + '\n```\n'

test('S15 kho lồng tiếng dùng chung: cùng bảng → xong ngay, bảng khác → chờ worker', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }
  // The admin owner is shared across runs on a persistent stack: a per-run
  // token in the table keeps this run from matching an earlier run's store.
  const ma = randomBytes(6).toString('hex')

  const taoTrang = async (markdown: string) => {
    const res = await request.post(`${baseURL}/api/agent/pages`, { headers: json, data: { title: `S15 ${ma} ${Date.now()}`, markdown } })
    expect(res.status()).toBe(201)
    return (await res.json()).id as string
  }
  const taoTask = async (pageId: string) => {
    const res = await request.post(`${baseURL}/api/agent/tasks`, { headers: json, data: { loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: VIDEO, giong: 'alloy' } } })
    expect(res.status()).toBe(201)
    return (await res.json()).id as string
  }
  const trangThai = async (id: string) =>
    (await (await request.get(`${baseURL}/api/agent/tasks/${id}`, { headers: auth })).json()).task.trangThai as string
  const idsCho = async () =>
    ((await (await request.get(`${baseURL}/api/agent/tasks?trangThai=cho`, { headers: auth })).json()).tasks as { id: string }[]).map((t) => t.id)

  // Page A, dubbed by a fake worker.
  const bangA = bang(`Xin chào ${ma}.`)
  const pageA = await taoTrang(FENCE + bangA)
  const data = Buffer.concat([randomBytes(16), Buffer.alloc(4000, 7)])
  const up = await request.post(`${baseURL}/api/files?name=${VIDEO}-s15.m4a`, { headers: { ...auth, 'content-type': 'audio/mp4' }, data })
  expect(up.status()).toBe(201)
  const fileId = (await up.json()).id as string
  const tA = await taoTask(pageA)
  expect((await request.post(`${baseURL}/api/agent/tasks/${tA}/nhan`, { headers: auth })).status()).toBe(200)
  expect((await request.post(`${baseURL}/api/agent/tasks/${tA}/xong`, { headers: json, data: { markdown: manifest(fileId) } })).status()).toBe(200)

  // Page B, same table: done at once, never queued.
  const pageB = await taoTrang(FENCE + bangA)
  const tB = await taoTask(pageB)
  expect(await trangThai(tB)).toBe('xong')
  expect(await idsCho()).not.toContain(tB)
  const mdB = (await (await request.get(`${baseURL}/api/agent/pages/${pageB}`, { headers: auth })).json()).markdown as string
  expect(mdB.match(/```dubtrack/g)).toHaveLength(1)
  expect(mdB).toContain(`/api/files/${fileId}`)

  // Page C, one Vietnamese cell differs: the worker runs as before.
  const tC = await taoTask(await taoTrang(FENCE + bang(`Chào bạn ${ma}.`)))
  expect(await trangThai(tC)).toBe('cho')
  expect(await idsCho()).toContain(tC)
  expect((await request.post(`${baseURL}/api/agent/tasks/${tC}/nhan`, { headers: auth })).status()).toBe(200)
  expect((await request.post(`${baseURL}/api/agent/tasks/${tC}/loi`, { headers: json, data: { thongBao: 'S15 dọn task chờ' } })).status()).toBe(200)
})
