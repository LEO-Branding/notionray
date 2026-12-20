import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { dangNhapAdmin } from './lib/dangNhap'

test('S13 Đồ thị: tìm trang, tập trung vào nút, mở trang từ thẻ xem trước', async ({ page, request, baseURL }, testInfo) => {
  // Login, two sync waits, the chunk load and the final navigation each wait up to 15 s.
  test.setTimeout(90_000)
  // An uncaught draw or chunk-load exception leaves the dialog looking fine, so collect them.
  const loi: string[] = []
  page.on('pageerror', (e) => loi.push(e.message))
  try {
    const key = await dangNhapAdmin(page)
    const auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }

    const ts = Date.now()
    const tieuDeDich = `Đích S13 ${ts}`
    const dich = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: tieuDeDich, markdown: 'Trang đích của đồ thị.' } })
    expect(dich.status()).toBe(201)
    const { id: dichId } = await dich.json()

    // The server derives `lienKet` from the `?page=` link, so the graph has an edge to draw.
    const tieuDeNguon = `Nguồn S13 ${ts}`
    const nguon = await request.post(`${baseURL}/api/agent/pages`, {
      headers: auth,
      data: { title: tieuDeNguon, markdown: `[Đích](?page=${dichId})` },
    })
    expect(nguon.status()).toBe(201)

    await page.goto('/')
    // Both pages arrive through sync; the graph stays on its empty state until the link is in the store.
    await expect(page.getByTestId('sidebar').getByText(tieuDeDich).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('sidebar').getByText(tieuDeNguon).first()).toBeVisible({ timeout: 15_000 })

    await page.getByTestId('do-thi-button').click()
    await expect(page.getByTestId('do-thi-dialog')).toBeVisible()
    await expect(page.locator('.do-thi-khong-gian')).toBeVisible({ timeout: 15_000 })
    // The canvas background is transparent, so any opaque pixel near the centre (fit-to-view
    // puts nodes there) means something was drawn; a blank canvas fails.
    await expect.poll(() => page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('.do-thi-khung-ve canvas')
      const ctx = c?.getContext('2d')
      if (!c || !ctx) return 0
      const x = Math.max(0, Math.floor(c.width / 2) - 30)
      const y = Math.max(0, Math.floor(c.height / 2) - 30)
      const { data } = ctx.getImageData(x, y, 60, 60)
      let n = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++
      return n
    }), { timeout: 15_000 }).toBeGreaterThan(0)

    const o = page.getByPlaceholder('Tìm trang…')
    await o.fill(tieuDeDich)
    // The first result is active by default, so Enter chooses it.
    await o.press('Enter')

    const the = page.getByTestId('do-thi-the')
    await expect(the).toContainText(tieuDeDich)
    // The edge exists: the target has exactly one incoming link, from the source page.
    await expect(the.locator('.do-thi-the-so > div').filter({ has: page.locator('dt', { hasText: 'trỏ về' }) }).locator('dd')).toHaveText('1')
    await page.getByTestId('do-thi-mo-trang').click()

    await expect(page.getByTestId('do-thi-dialog')).toBeHidden()
    await expect(page.getByTestId('page-title-input')).toHaveValue(tieuDeDich, { timeout: 10_000 })
    expect(loi).toEqual([])
  } finally {
    // Attached even when an earlier step throws: the page error is often the real cause.
    if (loi.length > 0) await testInfo.attach('page-errors', { body: loi.join('\n'), contentType: 'text/plain' })
  }
})

// Seeds two linked pages through the agent API, opens the target page, then the graph in
// local mode (adds the depth buttons: the widest, tallest toolbar state).
// `don` opens a third page that links to nothing, so local mode shows a lone node and the
// "Trang này chưa liên kết tới đâu" hint renders.
async function moDoThiQuanhTrang(page: Page, request: APIRequestContext, baseURL: string | undefined, rong: number, cao = 844, don = false) {
  await page.setViewportSize({ width: rong, height: cao })
  const key = await dangNhapAdmin(page)
  const auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const ts = Date.now()
  const tieuDe = `Đích S13 ${rong} ${ts}`
  const dich = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: tieuDe, markdown: 'Trang đích.' } })
  expect(dich.status()).toBe(201)
  const { id: dichId } = await dich.json()
  const nguon = await request.post(`${baseURL}/api/agent/pages`, {
    headers: auth,
    data: { title: `Nguồn S13 ${rong} ${ts}`, markdown: `[Đích](?page=${dichId})` },
  })
  expect(nguon.status()).toBe(201)

  let moId = dichId
  let tieuDeMo = tieuDe
  if (don) {
    tieuDeMo = `Đơn S13 ${rong} ${ts}`
    const lone = await request.post(`${baseURL}/api/agent/pages`, { headers: auth, data: { title: tieuDeMo, markdown: 'Không liên kết tới đâu.' } })
    expect(lone.status()).toBe(201)
    moId = (await lone.json()).id
  }
  await page.goto(`/?page=${moId}`)
  await expect(page.getByTestId('page-title-input')).toHaveValue(tieuDeMo, { timeout: 15_000 })
  await page.getByTestId('do-thi-button').evaluate((el: HTMLElement) => el.click())
  await expect(page.locator('.do-thi-khong-gian')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Quanh trang đang mở' }).click()
  await expect(page.getByRole('group', { name: 'Độ sâu' })).toBeVisible()
  return tieuDeMo
}

async function chonNodeTuTim(page: Page, tieuDe: string) {
  const thu = page.locator('.do-thi-tim-thu')
  if (await thu.count()) await thu.click()
  const o = page.getByPlaceholder('Tìm trang…')
  await o.fill(tieuDe)
  await o.press('Enter')
  await expect(page.getByTestId('do-thi-the')).toContainText(tieuDe)
  // Choosing the open page must not leave local mode: the overlap checks need the tallest toolbar.
  await expect(page.getByRole('group', { name: 'Độ sâu' })).toBeVisible()
}

const LOP_PHU = {
  thanh: '.do-thi-thanh',
  tim: '.do-thi-tim',
  the: '.do-thi-the',
  goiY: '.do-thi-goi-y',
  zoom: '.do-thi-zoom',
  chuGiai: '.do-thi-chu-giai',
}

// Visible overlays only (the hint exists just for a lone node). On phones the card is a
// bottom sheet that covers the legend on purpose.
async function cacLopChongNhau(page: Page): Promise<string[]> {
  return page.evaluate((sel) => {
    const hop: Record<string, DOMRect> = {}
    for (const [ten, s] of Object.entries(sel)) {
      const el = document.querySelector(s)
      if (el && el.getClientRects().length > 0) hop[ten] = el.getBoundingClientRect()
    }
    const dienThoai = window.innerWidth < 640
    const ten = Object.keys(hop)
    const loi: string[] = []
    for (let i = 0; i < ten.length; i++) {
      for (let j = i + 1; j < ten.length; j++) {
        if (dienThoai && ten[i] === 'the' && ten[j] === 'chuGiai') continue
        const a = hop[ten[i]]
        const b = hop[ten[j]]
        const ngang = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const doc = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (ngang > 0.5 && doc > 0.5) loi.push(`${ten[i]} x ${ten[j]}`)
      }
    }
    return loi
  }, LOP_PHU)
}

test('S13 Đồ thị trên điện thoại: thanh công cụ không cuộn ngang, nút đủ lớn để bấm', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  await moDoThiQuanhTrang(page, request, baseURL, 390)
  const kich = await page.getByRole('toolbar', { name: 'Công cụ đồ thị' }).evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    chieuCao: [...el.querySelectorAll('.do-thi-chon')].map((b) => b.getBoundingClientRect().height),
  }))
  expect(kich.scrollWidth).toBeLessThanOrEqual(kich.clientWidth)
  expect(kich.chieuCao.length).toBeGreaterThan(0)
  for (const h of kich.chieuCao) expect(h).toBeGreaterThanOrEqual(32)
})

// 844x390 is a phone held sideways: the card and the zoom pad compete for the right edge.
const CA_LOP_PHU: Array<{ rong: number; cao: number; don: boolean }> = [
  { rong: 390, cao: 844, don: false },
  { rong: 640, cao: 844, don: false },
  { rong: 700, cao: 844, don: true },
  { rong: 740, cao: 844, don: false },
  { rong: 768, cao: 844, don: false },
  { rong: 844, cao: 390, don: false },
]
for (const { rong, cao, don } of CA_LOP_PHU) {
  test(`S13 Đồ thị: các lớp phủ không chồng nhau ở ${rong}x${cao}px (local, thẻ mở, chú giải hiện${don ? ', gợi ý trang đơn' : ''})`, async ({ page, request, baseURL }) => {
    test.setTimeout(90_000)
    const tieuDe = await moDoThiQuanhTrang(page, request, baseURL, rong, cao, don)
    if (don) await expect(page.locator('.do-thi-goi-y')).toBeVisible()
    await chonNodeTuTim(page, tieuDe)
    if (rong >= 640) await expect(page.locator('.do-thi-chu-giai')).toBeVisible()
    expect(await cacLopChongNhau(page)).toEqual([])
    // "Mở trang" must stay on screen and clickable, not under the zoom pad.
    const nut = page.getByTestId('do-thi-mo-trang')
    await expect(nut).toBeInViewport({ ratio: 1 })
    const tren = await nut.evaluate((el) => {
      const q = el.getBoundingClientRect()
      const e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)
      return e === el || el.contains(e)
    })
    expect(tren).toBe(true)
  })
}

test('S13 Đồ thị: thu cửa sổ từ 1280 xuống 390px đóng chú giải và không lớp phủ nào chồng nhau', async ({ page, request, baseURL }) => {
  test.setTimeout(90_000)
  const tieuDe = await moDoThiQuanhTrang(page, request, baseURL, 1280)
  const nutChuGiai = page.locator('.do-thi-chu-giai [aria-expanded]').first()
  await expect(nutChuGiai).toHaveAttribute('aria-expanded', 'true')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(nutChuGiai).toHaveAttribute('aria-expanded', 'false')
  await chonNodeTuTim(page, tieuDe)
  expect(await cacLopChongNhau(page)).toEqual([])
})
