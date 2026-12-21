import { test, expect } from '@playwright/test'
import { dangNhapUser } from './lib/dangNhap'
import { datGiongLocalE2E } from './lib/giongLocal'
import { caiYtGia } from './lib/ytGia'
import { videoNgauNhien } from './lib/trangLongTieng'

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64')

test('S24 dubbing bookmark: ★ Lưu → danh sách → mở màn yt → Lồng tiếng → chip "đã lồng" → bỏ lưu', async ({ page, request, baseURL }) => {
  test.setTimeout(150_000)
  await datGiongLocalE2E(request, baseURL)
  const loiConsole: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && (m.text().includes('[youtube]') || m.text().includes('[dubbing]'))) loiConsole.push(m.text()) })
  await caiYtGia(page)
  await page.setViewportSize({ width: 1440, height: 900 })

  // CI has no guaranteed YouTube egress; the server route itself is covered by unit tests. The title carries the
  // video id so each row is told apart on a stack that keeps data between runs.
  await page.route('**/api/dubbing/oembed*', async (route) => {
    const v = new URL(route.request().url()).searchParams.get('v') ?? ''
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tieuDe: `Video thử S24 ${v}`, kenh: 'Kênh S24' }) })
  })

  // Random ids have no real thumbnail: i.ytimg.com would 404 (or be offline in CI) and the rows would swap to the placeholder.
  await page.route('https://i.ytimg.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG_1X1 }))

  await page.goto('/dubbing')
  await dangNhapUser(page, '/dubbing')
  await expect(page.getByTestId('dub-url')).toBeVisible({ timeout: 15_000 })
  // `tao` needs a chosen voice; wait for the list before "Lồng tiếng" below.
  await expect(page.getByTestId('dub-giong')).not.toHaveValue('')
  // The home list renders only once the workspace is open (`daNap`); "★ Lưu" before that saves nothing.
  await expect(page.getByTestId('dub-video-cua-toi')).toBeVisible({ timeout: 15_000 })

  const video = videoNgauNhien()
  const hang = (id: string) => page.getByTestId('dub-bookmark-hang').filter({ hasText: `Video thử S24 ${id}` })

  await page.getByTestId('dub-url').fill(`https://www.youtube.com/watch?v=${video}`)
  await page.getByTestId('dub-luu-link').click()
  await expect(page).toHaveURL(/[?&]tab=bookmark/)
  await expect(page.getByTestId('dub-bookmark-hang')).toHaveCount(1, { timeout: 15_000 })
  await expect(hang(video)).toHaveCount(1, { timeout: 15_000 })
  await expect(hang(video).getByTestId('dub-bookmark-chip')).toHaveText('chưa lồng')
  await expect(page.locator('.bn-editor')).toHaveCount(0)

  await page.reload()
  await expect(hang(video)).toHaveCount(1, { timeout: 15_000 })
  await expect(page.locator('.bn-editor')).toHaveCount(0)

  await hang(video).getByTestId('dub-bookmark-mo').click()
  await expect(page).toHaveURL(new RegExp(`[?&]yt=${video}`))
  await expect(page.getByTestId('dub-xem-yt')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('dub-luu')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.bn-editor')).toHaveCount(0)

  // The hand-off posts phu_de only after the new page synced, so the 201 can take a while.
  const guiTask = page.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/agent/tasks',
    { timeout: 60_000 },
  )
  const nutLongTieng = page.getByTestId('dub-yt-long-tieng')
  await expect(nutLongTieng).toBeEnabled()
  await nutLongTieng.click()
  expect((await guiTask).status()).toBe(201)
  await expect(page).toHaveURL(/[?&]v=/)
  expect(new URL(page.url()).searchParams.has('yt')).toBe(false)
  await expect(page.locator('.bn-editor')).toHaveCount(0)

  // The `yt` entry was replaced by the video, so Back lands on the bookmark list.
  await page.goBack()
  await expect(page).toHaveURL(/[?&]tab=bookmark/)
  await expect(hang(video).getByTestId('dub-bookmark-chip')).toHaveText('đã lồng', { timeout: 15_000 })
  await expect(hang(video).getByTestId('dub-bookmark-long-tieng')).toHaveCount(0)

  const khac = videoNgauNhien()
  await page.getByTestId('dub-url').fill(`https://youtu.be/${khac}`)
  await page.getByTestId('dub-luu-link').click()
  await expect(hang(khac)).toHaveCount(1, { timeout: 15_000 })
  await expect(page.getByTestId('dub-bookmark-hang')).toHaveCount(2)
  await hang(khac).getByTestId('dub-bookmark-xoa').click()
  await expect(hang(khac)).toHaveCount(0)
  await expect(page.getByTestId('dub-bookmark-hang')).toHaveCount(1)
  await expect(page.locator('.bn-editor')).toHaveCount(0)
  expect(loiConsole).toEqual([])
})
