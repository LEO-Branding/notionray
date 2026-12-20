import { test, expect } from '@playwright/test'
import { datKey, seedApiKey } from './lib/dangNhap'

test('S04 Link công khai /p/* xem được, không lộ trang ngoài cây', async ({ page, request, baseURL }) => {
  // A public 404 is the same for "outside the tree" and "never seeded" — prove
  // the owner sees seed-p10 (root page "Trang riêng seed") first, so the 404 at
  // the end is the tree check. Through the UI: /api/agent/* is admin-only and the
  // seed user is a plain `user`, so no owner-side HTTP route can prove it.
  await datKey(page, seedApiKey(), 'e2e-s04')
  await expect(page.locator('.page-button', { hasText: 'Trang riêng seed' }).first()).toBeVisible({ timeout: 15_000 })

  await page.goto('/p/seed-trang-cong-khai')
  await expect(page.getByText('Trang công khai seed').first()).toBeVisible({ timeout: 15_000 })
  const con = await request.get(`${baseURL}/api/public/doc/seed-trang-cong-khai/seed-p02`)
  expect(con.status()).toBe(200)
  const ngoai = await request.get(`${baseURL}/api/public/doc/seed-trang-cong-khai/seed-p10`)
  expect(ngoai.status()).toBe(404)
})
