import { randomBytes } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'
import { caiYtGia } from './lib/ytGia'
import { videoNgauNhien, taoTrangCoLongTieng, giaoChoThanhDuoi, batLongTiengVaPhat, doiThanhOnDinh } from './lib/trangLongTieng'

test('S20 phát nền: giao cho thanh dưới, sang trang khác vẫn phát, đưa về trang; mobile 390px', async ({ page, request, baseURL }) => {
  test.setTimeout(150_000)
  const loiConsole: string[] = []
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('[youtube]')) loiConsole.push(m.text()) })
  await caiYtGia(page)
  await page.setViewportSize({ width: 1440, height: 900 })

  const key = await dangNhapAdmin(page)
  const video = videoNgauNhien()
  const pageId = await taoTrangCoLongTieng(request, baseURL!, key, video, `S20 ${video}`)
  const tieuDeKhac = `S20 khác ${randomBytes(4).toString('hex')}`
  const trangKhac = await request.post(`${baseURL}/api/agent/pages`, {
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    data: { title: tieuDeKhac, markdown: 'Trang khác.\n' },
  })
  expect(trangKhac.status()).toBe(201)
  const { id: khacId } = await trangKhac.json()

  await page.goto(`/?page=${pageId}`)
  await giaoChoThanhDuoi(page)

  // Sidebar click, not `goto`: a reload would destroy the bar's player.
  await page.locator('.page-button', { hasText: tieuDeKhac }).first().click()
  await expect(page).toHaveURL(new RegExp(`page=${khacId}`))
  await expect(page.getByTestId('phat-nen')).toBeVisible()
  await expect(page.getByTestId('phat-nen-phat')).toHaveText('Tạm dừng')

  await page.getByTestId('phat-nen-ve-trang').click()
  await expect(page).toHaveURL(new RegExp(`page=${pageId}`))
  await expect(page.getByTestId('youtube-dang-phat-nen')).toBeVisible()

  await page.getByTestId('youtube-dua-ve-trang').click()
  await expect(page.getByTestId('phat-nen')).toHaveCount(0)
  await expect(page.getByTestId('youtube-nghe-long-tieng')).toBeVisible()

  // The main real-world path: no "Phát nền" press, the viewer just leaves a playing page.
  await page.goto(`/?page=${pageId}`)
  await batLongTiengVaPhat(page)
  await page.locator('.page-button', { hasText: tieuDeKhac }).first().click()
  await expect(page).toHaveURL(new RegExp(`page=${khacId}`))
  await expect(page.getByTestId('phat-nen')).toBeVisible()
  await doiThanhOnDinh(page)
  await page.getByTestId('phat-nen-dong').click()
  await expect(page.getByTestId('phat-nen')).toHaveCount(0)

  // Fresh load so the bar's layout query starts from the phone viewport.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/?page=${pageId}`)
  await giaoChoThanhDuoi(page)
  const thanh = await page.getByTestId('phat-nen').boundingBox()
  expect(Math.abs(thanh!.height - 64)).toBeLessThanOrEqual(1)
  await page.getByTestId('phat-nen-mo-rong').click()
  await expect(page.getByTestId('phat-nen-sheet')).toBeVisible()
  const o = await page.getByTestId('phat-nen-o').boundingBox()
  expect(o!.width).toBeGreaterThanOrEqual(200)
  expect(o!.height).toBeGreaterThanOrEqual(200)

  expect(loiConsole).toEqual([])
})
