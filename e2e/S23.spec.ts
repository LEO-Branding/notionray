import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'
import { caiYtGia } from './lib/ytGia'
import { videoNgauNhien, taoTrangCoLongTieng } from './lib/trangLongTieng'

test('S23 dubbing mobile 390×844: thanh tab, màn video xếp một cột, thanh phát nền nằm trên thanh tab', async ({ page, request, baseURL }) => {
  test.setTimeout(150_000)
  const loiConsole: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && (m.text().includes('[youtube]') || m.text().includes('[dubbing]'))) loiConsole.push(m.text()) })
  await caiYtGia(page)
  await page.setViewportSize({ width: 390, height: 844 })

  const key = await dangNhapAdmin(page)
  const video = videoNgauNhien()
  const pageId = await taoTrangCoLongTieng(request, baseURL!, key, video, `S23 ${video}`, 30_000)
  const khac = videoNgauNhien()
  await taoTrangCoLongTieng(request, baseURL!, key, khac, `S23 khác ${khac}`)

  await page.goto('/dubbing')
  const tab = page.getByTestId('dub-tab')
  await expect(tab).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('dub-url')).toHaveCount(0)
  const muc = await tab.locator('button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
  expect(muc).toHaveLength(3)
  for (const h of muc) expect(h).toBeGreaterThanOrEqual(44)

  await page.locator(`[data-testid="dub-video"][data-page-id="${pageId}"]`).click()
  await expect(page).toHaveURL(new RegExp(`[?&]v=${pageId}`))

  const khung = page.getByTestId('youtube-iframe')
  await expect(khung).toBeVisible({ timeout: 20_000 })
  const top = async (id: string) => (await page.getByTestId(id).boundingBox())!.y
  expect(await top('youtube-iframe')).toBeLessThan(await top('dub-phu-de'))
  expect(await top('dub-phu-de')).toBeLessThan(await top('dub-xem-tieu-de'))
  expect(await top('dub-xem-tieu-de')).toBeLessThan(await top('dub-chip-giong'))
  expect(await top('dub-chip-giong')).toBeLessThan(await top('dub-hanh-dong'))
  expect(await top('dub-hanh-dong')).toBeLessThan(await top('dub-video-khac'))
  expect((await khung.boundingBox())!.width).toBeGreaterThanOrEqual(389)

  for (const sel of ['.bn-editor', '[data-testid=breadcrumb]', '[data-testid^=nhan-chip]', 'table']) {
    await expect(page.locator(sel)).toHaveCount(0)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  const chip = page.getByTestId('dub-chip').first()
  await chip.click()
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('youtube-dang-tai-am')).toHaveCount(0, { timeout: 15_000 })
  // The fake player is built lazily; `phat(0)` indexes the first one and throws before it exists.
  await expect(page.locator('[data-yt-gia]')).toHaveCount(1, { timeout: 15_000 })
  await page.evaluate(() => (window as unknown as { __ytGia: { phat: (i: number) => void } }).__ytGia.phat(0))
  await expect(page.getByTestId('dub-phu-de-viet')).toContainText('Xin chào', { timeout: 15_000 })

  await page.getByTestId('dub-tab-video').click()
  const thanh = page.getByTestId('phat-nen')
  await expect(thanh).toBeVisible({ timeout: 15_000 })
  const hopThanh = (await thanh.boundingBox())!
  expect(hopThanh.y + hopThanh.height).toBeLessThanOrEqual((await tab.boundingBox())!.y + 1)

  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`[?&]v=${pageId}`))

  await page.getByTestId('dub-tab-bookmark').click()
  await expect(page).toHaveURL(/[?&]tab=bookmark/)
  await expect(page.getByTestId('dub-bookmark')).toBeVisible({ timeout: 15_000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(loiConsole).toEqual([])
})
