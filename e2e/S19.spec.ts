import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapUser } from './lib/dangNhap'
import { datGiongLocalE2E, GIONG_LOCAL_E2E, NHAN_NHOM_LOCAL } from './lib/giongLocal'

// 1x1 transparent PNG, every chunk CRC verified (libpng rejects a bad critical-chunk CRC).
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64')

// YouTube ids are 11 chars of [A-Za-z0-9_-]; a random one per run keeps rows of earlier runs on a persistent stack apart.
const videoNgauNhien = () => randomBytes(8).toString('base64url').slice(0, 11)

test('S19 giao diện dubbing: thêm video hiện ở Video của tôi; mobile có thanh tab và không tràn ngang', async ({ page, request, baseURL }) => {
  test.setTimeout(120_000)
  // An ordinary user can dub only with a local voice, so the stack needs some before the picker has anything to offer.
  await datGiongLocalE2E(request, baseURL)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/dubbing')
  await expect(page.getByTestId('dub-dang-nhap')).toBeVisible()
  await dangNhapUser(page, '/dubbing')
  await expect(page).toHaveURL(/\/dubbing(\?|$)/)
  await expect(page.getByTestId('dub-thanh')).toBeVisible()
  await expect(page.getByTestId('dub-url')).toBeVisible({ timeout: 15_000 })

  const giong = page.getByTestId('dub-giong')
  await expect(giong.locator(`optgroup[label="${NHAN_NHOM_LOCAL}"]`)).toHaveCount(1, { timeout: 15_000 })
  await expect(giong.locator('optgroup')).toHaveCount(1)
  await expect(giong.locator('option')).toHaveCount(GIONG_LOCAL_E2E.length)

  // A random id has no real thumbnail: i.ytimg.com would 404 (or be offline in CI) and the card would swap the img for the placeholder.
  await page.route('https://i.ytimg.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG_1X1 }))

  const videoId = videoNgauNhien()
  await page.getByTestId('dub-url').fill(`https://youtu.be/${videoId}`)
  await page.getByTestId('dub-gui').click()
  await page.waitForURL(/[?&]v=/)
  const pageId = new URL(page.url()).searchParams.get('v')!

  await page.getByRole('button', { name: 'Video của tôi' }).click()
  await expect(page.getByTestId('dub-video-cua-toi')).toBeVisible()
  // Scoped by page id: the list holds every learn page, and a persistent stack keeps rows from earlier runs.
  const dong = page.locator(`[data-testid="dub-video"][data-page-id="${pageId}"]`)
  await expect(dong).toBeVisible({ timeout: 15_000 })
  await expect(dong.locator(`img[src*="/vi/${videoId}/mqdefault.jpg"]`)).toHaveCount(1)
  await expect(dong.getByTestId('dub-video-chip')).toHaveText('đang chạy')

  // The app paints its background on :root (index.css), not on body.
  const nenGoc = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  expect(nenGoc).toBe('rgb(9, 9, 13)')

  await page.setViewportSize({ width: 390, height: 844 })
  const tab = page.getByTestId('dub-tab')
  await expect(tab).toBeVisible()
  await page.getByTestId('dub-tab-them').click()
  const them = page.getByTestId('dub-them-video')
  await expect(them).toBeVisible()

  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  const o = await page.getByTestId('dub-url').boundingBox()
  expect(o!.width).toBeGreaterThanOrEqual(200)
  expect(await page.getByTestId('dub-url').evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px')

  for (const vung of [them, tab]) {
    const chieuCao = await vung.locator('button:visible').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
    expect(chieuCao.length).toBeGreaterThan(0)
    for (const h of chieuCao) expect(h).toBeGreaterThanOrEqual(44)
  }
})
