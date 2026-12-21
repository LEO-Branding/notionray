import { test, expect } from '@playwright/test'
import { dangNhapUser } from './lib/dangNhap'

test('S26 Device login from the app: approval page with tuApp shows the app link and the poll hands out the key', async ({ page, request }) => {
  const batDau = await request.post('/api/device/start', { data: { hostname: 'NotionRay-Android' } })
  expect(batDau.ok()).toBe(true)
  const { userCode, deviceCode } = (await batDau.json()) as { userCode: string; deviceCode: string }

  // Its own key, not the seed key: a downstream deployment can add scenarios that revoke the seed key before this one runs.
  await dangNhapUser(page)
  await page.goto(`/?thietBi=${userCode}&tuApp=1`)
  await expect(page.getByTestId('thiet-bi-dialog')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('thiet-bi-dialog')).not.toContainText('notionray-mcp login')
  await expect(page.getByTestId('thiet-bi-ma')).toHaveText(userCode)

  await page.getByTestId('thiet-bi-xac-nhan').fill(userCode.slice(-4))
  await page.getByTestId('thiet-bi-cho-phep').click()
  await expect(page.getByTestId('thiet-bi-mo-app')).toHaveAttribute('href', 'notionray://login')

  const poll = await request.post('/api/device/poll', { data: { deviceCode } })
  expect(poll.ok()).toBe(true)
  const body = (await poll.json()) as { trangThai: string; key?: string }
  expect(body.trangThai).toBe('san_sang')
  expect(body.key).toMatch(/^nk:/)
})
