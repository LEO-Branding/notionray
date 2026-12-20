import { test, expect, type Locator } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'
import { caiYtGia } from './lib/ytGia'
import { videoNgauNhien, taoTrangCoLongTieng, giaoChoThanhDuoi } from './lib/trangLongTieng'

async function hop(o: Locator) {
  const b = await o.boundingBox()
  expect(b).not.toBeNull()
  return b!
}

function expectKichThuoc(b: { width: number; height: number }, w: number, h: number) {
  expect(Math.abs(b.width - w)).toBeLessThanOrEqual(1)
  expect(Math.abs(b.height - h)).toBeLessThanOrEqual(1)
}

test('S21 xem / nghe: Nghe thu video về 200×200 kèm phụ đề lớn, nhớ qua tải lại, thanh dưới theo; mobile 390px', async ({ page, request, baseURL }) => {
  test.setTimeout(150_000)
  const loiConsole: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('[youtube]')) loiConsole.push(m.text()) })
  await caiYtGia(page)
  await page.setViewportSize({ width: 1440, height: 900 })

  const key = await dangNhapAdmin(page)
  const video = videoNgauNhien()
  // 30 s rows: the fake player's clock is real time, so a short row would race the subtitle checks on a slow runner.
  const pageId = await taoTrangCoLongTieng(request, baseURL!, key, video, `S21 ${video}`, 30_000)

  await page.goto(`/?page=${pageId}`)
  await page.getByTestId('youtube-che-do-nghe').click()
  await expect(page.getByTestId('youtube-che-do-nghe')).toHaveAttribute('aria-pressed', 'true')
  const khung = page.getByTestId('youtube-iframe')
  expectKichThuoc(await hop(khung), 200, 200)
  const bang = page.getByTestId('youtube-bang-nghe')
  await expect(bang).toBeVisible()
  expect((await hop(bang)).x).toBeGreaterThanOrEqual((await hop(khung)).x + (await hop(khung)).width - 1)

  // Dub stays off: the subtitle comes from the row-time ticker, which needs the player ready first.
  await expect(page.getByTestId('youtube-nghe-long-tieng')).toBeEnabled({ timeout: 20_000 })
  await page.evaluate(() => (window as unknown as { __ytGia: { phat: (i: number) => void } }).__ytGia.phat(0))
  await expect(page.getByTestId('youtube-nghe-viet')).toContainText('Xin chào', { timeout: 15_000 })
  expect(await page.evaluate(() => localStorage.getItem('youtube.cheDo'))).toBe('nghe')

  await page.reload()
  await expect(page.getByTestId('youtube-che-do-nghe')).toHaveAttribute('aria-pressed', 'true')
  expectKichThuoc(await hop(page.getByTestId('youtube-iframe')), 200, 200)

  await giaoChoThanhDuoi(page)
  expectKichThuoc(await hop(page.getByTestId('phat-nen-iframe')), 200, 200)
  await expect(page.locator('.phat-nen-thongtin').getByTestId('phat-nen-phu-de')).toBeVisible()
  await page.getByTestId('phat-nen-che-do-xem').click()
  await expect(page.getByTestId('phat-nen-che-do-xem')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => Math.abs((await hop(page.getByTestId('phat-nen-iframe'))).width - 360)).toBeLessThanOrEqual(1)
  await page.getByTestId('phat-nen-che-do-nghe').click()
  await expect(page.getByTestId('phat-nen-che-do-nghe')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('phat-nen-dong').click()
  await expect(page.getByTestId('phat-nen')).toHaveCount(0)

  // Fresh load so the bar's layout query starts from the phone viewport; the preference is still Nghe.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/?page=${pageId}`)
  await expect(page.getByTestId('youtube-che-do-nghe')).toHaveAttribute('aria-pressed', 'true')
  const khungDt = await hop(page.getByTestId('youtube-iframe'))
  expectKichThuoc(khungDt, 200, 200)
  expect(khungDt.y + khungDt.height).toBeLessThanOrEqual((await hop(page.getByTestId('youtube-bang-nghe'))).y + 1)

  await giaoChoThanhDuoi(page)
  await page.getByTestId('phat-nen-mo-rong').click()
  await expect(page.getByTestId('phat-nen-sheet').getByTestId('phat-nen-che-do')).toBeVisible()
  const iframe = await hop(page.getByTestId('phat-nen-iframe'))
  expectKichThuoc(iframe, 200, 200)
  const o = await hop(page.getByTestId('phat-nen-o'))
  expect(Math.abs(o.x + o.width / 2 - 195)).toBeLessThanOrEqual(1)
  await expect(page.getByTestId('phat-nen-o').getByTestId('phat-nen-phu-de')).toContainText('Xin chào')
  const phuDe = await hop(page.getByTestId('phat-nen-o').getByTestId('phat-nen-phu-de'))
  expect(phuDe.y).toBeGreaterThanOrEqual(iframe.y + iframe.height - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  expect(loiConsole).toEqual([])
})
