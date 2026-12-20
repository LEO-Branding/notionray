import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'

const VIDEO = 'dQw4w9WgXcQ'
const FENCE = '```youtube\n' + JSON.stringify({ url: `https://youtu.be/${VIDEO}`, videoId: VIDEO }) + '\n```\n'

test('S09 Learn: block youtube tạo task phu_de, worker giả trả bảng phụ đề', async ({ page, request, baseURL }) => {
  // The last assertion waits out a 5 s poll tick (see there); 30 s is not enough headroom on CI.
  test.setTimeout(60_000)
  // Admin key from the taoKey CLI — the seed user is role `user` and cannot call /api/agent/*.
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }

  const tao = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: `S09 ${Date.now()}`, markdown: FENCE } })
  expect(tao.status()).toBe(201)
  const { id: pageId } = await tao.json()

  await page.goto(`/?page=${pageId}`)
  // Negative assertions: `youtube-nghe-long-tieng` staying at 0 is
  // ALSO true if the Player chunk failed to load, if `napYtApi` rejected, or if
  // it just hung — none of those are "no dubtrack yet". Pin the player is
  // actually up before doing anything else.
  // `youtube-player-loi` count 0 alone is a WEAK pin here: that testid only
  // renders once `THOI_HAN_SAN_SANG_MS` (15 s, Player.tsx) elapses without
  // `onReady`, so right after `goto` it reads 0 whether the player is fine or
  // just hasn't timed out yet. The iframe-visible assertion below is the real pin.
  await expect(page.getByTestId('youtube-player-loi')).toHaveCount(0)
  await expect(page.getByTestId('youtube-player-load-failed')).toHaveCount(0)
  await expect(page.locator('[data-testid="youtube-iframe"] iframe')).toBeVisible()

  await page.getByTestId('youtube-lay-phu-de').click()
  await expect(page.getByTestId('youtube-chip')).toBeVisible()

  const cho = await (await request.get(`${baseURL}/api/agent/tasks?trangThai=cho`, { headers: auth })).json()
  // Scoped by pageId, not just `loai`: `notion-review-admin` is reused across
  // runs on a persistent stack, so a run interrupted between `taoTask` and
  // `/xong` leaves a `cho` task behind that a bare `loai` match would claim.
  const task = cho.tasks.find((t: { loai: string; pageId: string }) => t.loai === 'phu_de' && t.pageId === pageId)
  // Server chuẩn hoá `duLieu.url` về watch?v=<id> sau khi tách videoId.
  expect(task).toMatchObject({ pageId, duLieu: { url: `https://www.youtube.com/watch?v=${VIDEO}`, videoId: VIDEO } })
  expect((await request.post(`${baseURL}/api/agent/tasks/${task.id}/nhan`, { headers: auth })).status()).toBe(200)
  // Một hàng KHÔNG đọc được thời gian ("chưa rõ") ghim hợp đồng `.i`:
  // nó phải bị `timDuLieu`/`layChiSoHangHopLe` bỏ qua trong im lặng,
  // không làm lệch chỉ số của hàng hợp lệ phía dưới hay làm hỏng cả bảng.
  const md = '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n| 00:00.0–00:04.2 | Hello and welcome. | Xin chào và chào mừng. |\n| chưa rõ | Uh, well. | Ừm, thì. |\n'
  expect((await request.post(`${baseURL}/api/agent/tasks/${task.id}/xong`, { headers: auth, data: { markdown: md } })).status()).toBe(200)

  await expect(page.locator('[contenteditable="true"]').first()).toContainText('Xin chào và chào mừng.', { timeout: 10_000 })
  // "Phụ đề đã về" toast (cauXong của chayTask trong YoutubeBlockUI.tsx).
  await expect(page.getByRole('status').filter({ hasText: 'Phụ đề đã về' })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('youtube-nghe-long-tieng')).toHaveCount(0)
  // Same caveat as the first check above: count 0 is weak this soon after
  // load (15 s window not yet elapsed) — the iframe-visible assertion below
  // is what actually pins the player still being up after the round trip.
  await expect(page.getByTestId('youtube-player-loi')).toHaveCount(0)
  await expect(page.getByTestId('youtube-player-load-failed')).toHaveCount(0)
  await expect(page.locator('[data-testid="youtube-iframe"] iframe')).toBeVisible()
  // Two gates on `disabled`, and the slow one is NOT the table: `timDuLieu` sees
  // the table the moment CRDT delivers it (the assertion above), but the button
  // also waits for `dangCho` to clear, and that only happens when
  // `theoDoiTaskAi` polls the task — `setInterval` of 5 s, first tick 5 s AFTER
  // the click. The whole /nhan + /xong round trip finishes inside ~1 s, so the
  // default 5 s expect timeout expires just before that first tick and the test
  // fails on a button that is about to become enabled (reproduced locally).
  await expect(page.getByTestId('youtube-long-tieng')).toBeEnabled({ timeout: 15_000 })
})
