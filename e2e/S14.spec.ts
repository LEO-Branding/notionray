import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'

const TOAST_3D = 'Không tải được chế độ 3D, đã quay về 2D'
const CANVAS_3D = '.do-thi-khong-gian canvas'

interface TieuDe { tieuDeDich: string; tieuDeNguon: string }

// Two linked pages so the graph has something to render.
async function dungDoThi(page: Page, request: APIRequestContext, baseURL: string | undefined): Promise<TieuDe> {
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const ts = Date.now()
  const tieuDeDich = `Đích S14 ${ts}`
  const tieuDeNguon = `Nguồn S14 ${ts}`
  const dich = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: tieuDeDich, markdown: 'Trang đích của đồ thị 3D.' } })
  expect(dich.status()).toBe(201)
  const { id: dichId } = await dich.json()
  const nguon = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: tieuDeNguon, markdown: `[Đích](?page=${dichId})` } })
  expect(nguon.status()).toBe(201)
  return { tieuDeDich, tieuDeNguon }
}

async function moDoThi(page: Page, tieuDe: TieuDe) {
  await expect(page.getByTestId('sidebar').getByText(tieuDe.tieuDeDich).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('sidebar').getByText(tieuDe.tieuDeNguon).first()).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('do-thi-button').click()
  await expect(page.getByTestId('do-thi-dialog')).toBeVisible()
  await expect(page.locator('.do-thi-khong-gian')).toBeVisible({ timeout: 15_000 })
}

const nut = (page: Page, ten: '2D' | '3D') =>
  page.getByRole('toolbar', { name: 'Công cụ đồ thị' }).getByRole('button', { name: ten, exact: true })

// The 3D renderer is the only canvas in the space while 3D is on, so a webgl2 context on it
// proves a real render, which the jsdom mocks cannot.
const coWebgl2 = (page: Page) => page.evaluate((sel) => {
  const c = document.querySelector<HTMLCanvasElement>(sel)
  return c !== null && c.getContext('webgl2') !== null
}, CANVAS_3D)

// A skipped scenario fails the e2e sensor, so a browser without WebGL2 must fail loudly.
async function canWebgl2(page: Page) {
  const ok = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null)
  expect(ok, 'Chromium needs WebGL2 (swiftshader args in e2e/playwright.config.ts)').toBe(true)
}

test('S14 3D: bật, canvas webgl2, không lỗi, về 2D', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const tieuDe = await dungDoThi(page, request, baseURL)
  await page.goto('/')
  await canWebgl2(page)
  await moDoThi(page, tieuDe)

  // Listen only from here: startup (SSO, sync, WebSocket) and favicon/API resource-load
  // noise is not about 3D. Uncaught page errors stay strict; console errors skip resource loads.
  const loi: string[] = []
  page.on('pageerror', (e) => loi.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) loi.push(m.text())
  })
  await nut(page, '3D').click()
  await expect(nut(page, '3D')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => coWebgl2(page), { timeout: 15_000 }).toBe(true)

  await nut(page, '2D').click()
  await expect(nut(page, '2D')).toHaveAttribute('aria-pressed', 'true')
  await expect(nut(page, '3D')).toHaveAttribute('aria-pressed', 'false')
  expect(loi).toEqual([])
})

test('S14 chunk 3D bị chặn → toast, 2D, bấm lại tải lại trang rồi 3D chạy', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const tieuDe = await dungDoThi(page, request, baseURL)
  await page.goto('/')
  await canWebgl2(page)
  await moDoThi(page, tieuDe)

  const chunk = '**/assets/DoThiCanvas3D-*.js'
  await page.route(chunk, (r) => r.abort())
  await nut(page, '3D').click()
  await expect(page.getByText(TOAST_3D)).toBeVisible({ timeout: 15_000 })
  await expect(nut(page, '2D')).toHaveAttribute('aria-pressed', 'true')

  // Chromium caches a failed dynamic import per URL, so the second click reloads the page
  // instead of re-importing; the reload is what lets the chunk load once it is reachable.
  await page.unroute(chunk)
  await Promise.all([page.waitForEvent('load'), nut(page, '3D').click()])
  await moDoThi(page, tieuDe)
  await nut(page, '3D').click()
  await expect(nut(page, '3D')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => coWebgl2(page), { timeout: 15_000 }).toBe(true)
})

test('S14 mất context WebGL → toast + 2D', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const tieuDe = await dungDoThi(page, request, baseURL)
  await page.goto('/')
  await canWebgl2(page)
  await moDoThi(page, tieuDe)

  await nut(page, '3D').click()
  await expect.poll(() => coWebgl2(page), { timeout: 15_000 }).toBe(true)
  const mat = await page.evaluate((sel) => {
    const gl = document.querySelector<HTMLCanvasElement>(sel)?.getContext('webgl2')
    const ext = gl?.getExtension('WEBGL_lose_context')
    ext?.loseContext()
    return ext != null
  }, CANVAS_3D)
  expect(mat, 'WEBGL_lose_context extension must exist on the 3D canvas').toBe(true)

  await expect(page.getByText(TOAST_3D)).toBeVisible({ timeout: 10_000 })
  await expect(nut(page, '2D')).toHaveAttribute('aria-pressed', 'true')
})
