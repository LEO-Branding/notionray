import { test, expect } from '@playwright/test'
import { datKey, seedApiKey } from './lib/dangNhap'

test('S05 Xuất JSON rồi nhập lại không lỗi', async ({ page }) => {
  await datKey(page, seedApiKey(), 'e2e-s05')
  // DataSection lives inside the "Dữ liệu" SidebarTool popover (src/App.tsx:1322),
  // closed by default and its children unmounted while closed (SidebarTool.tsx:67).
  await page.getByTestId('sidebar-tool-data').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-json-button').click(),
  ])
  const file = await download.path()
  expect(file).not.toBeNull()
  const { readFileSync } = await import('node:fs')
  const noiDung = readFileSync(file as string, 'utf8')
  expect(noiDung).toContain('Trang công khai seed')
  // The popover stays open after the export click (it closes on outside click/Esc only).
  await page.getByTestId('import-json-input').setInputFiles(file as string)
  // `handleImportJson` (src/components/DataSection.tsx:64-77) is async — an
  // immediate `role=alert` count check races it and passes before the import
  // even runs. Wait for its success toast instead (role="status", exact text
  // `Đã nhập ${count} trang.` from DataSection.tsx).
  await expect(page.getByRole('status').filter({ hasText: /Đã nhập \d+ trang/ })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  // Import always mints NEW ids (never overwrites, per DataSection.tsx's own
  // comment) — the seed page's title now shows up TWICE: once from seed, once
  // from the page the import just added.
  await expect(page.locator('.page-button', { hasText: 'Trang công khai seed' })).toHaveCount(2)
})
