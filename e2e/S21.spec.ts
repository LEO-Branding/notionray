import { test, expect, type Locator, type Page } from '@playwright/test'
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

/** Distance from the viewport bottom at which a toast / the floating mini player would sit now. */
async function dayLopNoi(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const lop = (dung: (el: HTMLElement) => void) => {
      const el = document.createElement('div')
      dung(el)
      document.body.append(el)
      const day = Number.parseFloat(getComputedStyle(el).bottom)
      el.remove()
      return day
    }
    return [
      lop((el) => { el.className = 'toast-host' }),
      lop((el) => { el.className = 'youtube-hop'; el.dataset.noi = 'true' }),
    ]
  })
}

/** The tile's top edge, measured from the viewport bottom. */
async function dinhO(page: Page): Promise<number> {
  const o = await hop(page.getByTestId('phat-nen-o'))
  return page.viewportSize()!.height - o.y
}

const NEN_DANG_CHON = 'rgba(255, 255, 255, 0.12)'
const NEN_RE_CHUOT = 'rgba(255, 255, 255, 0.07)'

test('S21 xem / nghe: Nghe thu video về 200×200 kèm phụ đề lớn, nhớ qua tải lại, thanh dưới theo; mobile 390px', async ({ page, request, baseURL }) => {
  test.setTimeout(150_000)
  const loiConsole: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('[youtube]')) loiConsole.push(m.text())
  })
  await caiYtGia(page)
  await page.setViewportSize({ width: 1440, height: 900 })

  const key = await dangNhapAdmin(page)
  const video = videoNgauNhien()
  // 30 s rows: the fake player's clock is real time, so a short row would race the subtitle checks on a slow runner.
  const pageId = await taoTrangCoLongTieng(request, baseURL!, key, video, `S21 ${video}`, 30_000)

  await page.goto(`/?page=${pageId}`)
  await page.getByTestId('youtube-che-do-nghe').click()
  await expect(page.getByTestId('youtube-che-do-nghe')).toHaveAttribute('aria-pressed', 'true')
  // The pressed rule ties in specificity with the block's generic button hover, so only computed style tells.
  // The buttons fade their background, so let running transitions end before reading the colour.
  const nen = (id: string) => page.getByTestId(id).evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations().map((a) => a.finished))
    return getComputedStyle(el).backgroundColor
  })
  await page.mouse.move(0, 0)
  const nenChon = await nen('youtube-che-do-nghe')
  expect(nenChon).not.toBe(await nen('youtube-che-do-xem'))
  await page.getByTestId('youtube-che-do-nghe').hover()
  await expect(page.getByTestId('youtube-che-do-nghe')).toHaveCSS('background-color', nenChon)

  const khung = page.getByTestId('youtube-iframe')
  expectKichThuoc(await hop(khung), 200, 200)
  const bang = page.getByTestId('youtube-bang-nghe')
  await expect(bang).toBeVisible()
  const hopBang = await hop(bang)
  const hopKhung = await hop(khung)
  expect(hopBang.x).toBeGreaterThanOrEqual(hopKhung.x + hopKhung.width - 1)
  expect(hopBang.width).toBeGreaterThan(0)
  expect(hopBang.height).toBeGreaterThan(0)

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
  await expect(page.locator('.phat-nen-thongtin').getByTestId('phat-nen-phu-de')).toContainText('Xin chào')
  const dinhNghe = await dinhO(page)
  for (const day of await dayLopNoi(page)) expect(day).toBeGreaterThanOrEqual(dinhNghe)

  // Computed style, not declaration text: the pressed look must win over hover, and hover over the default.
  const nutNghe = page.getByTestId('phat-nen-che-do-nghe')
  const nutXem = page.getByTestId('phat-nen-che-do-xem')
  await expect(nutNghe).toHaveCSS('background-color', NEN_DANG_CHON)
  await nutNghe.hover()
  await expect(nutNghe).toHaveCSS('background-color', NEN_DANG_CHON)
  await nutXem.hover()
  await expect(nutXem).toHaveCSS('background-color', NEN_RE_CHUOT)

  // 768-1023px keeps the desktop bar: time text, volume slider and toggle must not overlap.
  await page.setViewportSize({ width: 800, height: 900 })
  await expect(page.getByTestId('phat-nen-mo-rong')).toHaveCount(0)
  const thoiGian = await hop(page.getByTestId('phat-nen-thoi-gian'))
  const nhomCheDo = await hop(page.getByTestId('phat-nen-che-do'))
  const amLuong = await hop(page.getByTestId('phat-nen-am-luong-goc'))
  expect(thoiGian.x + thoiGian.width).toBeLessThanOrEqual(amLuong.x)
  expect(amLuong.x + amLuong.width).toBeLessThanOrEqual(nhomCheDo.x)
  const nutDong = await hop(page.getByTestId('phat-nen-dong'))
  expect(nutDong.x + nutDong.width).toBeLessThanOrEqual(800)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800)
  await page.setViewportSize({ width: 1440, height: 900 })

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

  // 320px: the sheet row still fits, each button on one line.
  await page.setViewportSize({ width: 320, height: 640 })
  const soDong = await page.getByTestId('phat-nen-ve-trang').evaluate((el) => {
    const chu = document.createRange()
    chu.selectNodeContents(el)
    return new Set([...chu.getClientRects()].map((r) => Math.round(r.top))).size
  })
  expect(soDong).toBe(1)
  const dongDt = await hop(page.getByTestId('phat-nen-dong'))
  expect(dongDt.x + dongDt.width).toBeLessThanOrEqual(320)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.setViewportSize({ width: 390, height: 844 })

  // Collapsing the tile gives its spot back to the toast and the mini player.
  await page.getByTestId('phat-nen-mo-rong').click()
  const dinhDt = await dinhO(page)
  const truoc = await dayLopNoi(page)
  for (const day of truoc) expect(day).toBeGreaterThanOrEqual(dinhDt)
  await page.getByTestId('phat-nen-thu-gon').click()
  await expect(page.getByTestId('phat-nen-o')).toBeHidden()
  const sau = await dayLopNoi(page)
  sau.forEach((day, i) => expect(day).toBeLessThanOrEqual(truoc[i] - 290))

  expect(loiConsole).toEqual([])
})
