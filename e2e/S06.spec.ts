import { test, expect } from '@playwright/test'

async function dienVaGui(page: import('@playwright/test').Page, ten: string) {
  await page.goto('/p/seed-form')
  const form = page.getByTestId('form-dien')
  await expect(form).toBeVisible({ timeout: 15_000 })
  // NOT `form.getByRole('textbox')`: the read-only BlockNote editor rendered as
  // `{children}` (src/public/FormDien.tsx) is itself Tiptap's ProseMirror root,
  // which Tiptap always tags `role="textbox"` — that resolves FIRST and `.fill()`
  // throws. `form-question-text` is the actual answer textarea for seed-q1
  // (kind: 'text', batBuoc: true — server/src/seed/fixture.ts).
  await form.getByTestId('form-question-text').first().fill(ten)
  await form.getByTestId('form-dien-chan').getByRole('button').last().click()
}

test('S06 Nộp form công khai; quá trần TRAN_PHAN_HOI_MOI_FORM bị chặn', async ({ browser }) => {
  // Server runs with TRAN_PHAN_HOI_MOI_FORM=4 and seed holds 3 responses: this one is the fourth.
  const a = await (await browser.newContext()).newPage()
  await dienVaGui(a, 'S06 người thứ tư')
  await expect(a.getByTestId('form-dien-cam-on')).toBeVisible({ timeout: 10_000 })
  const b = await (await browser.newContext()).newPage()
  await dienVaGui(b, 'S06 người thứ năm')
  // Assert the SPECIFIC cap wording (server/src/tran.ts kiemTranPhanHoi: "đã
  // nhận đủ N phản hồi"), not just "some alert" in the same slot — a validation
  // error (thieu-bat-buoc) or a network failure also renders role=alert there
  // and would pass a looser `toBeVisible()` check falsely.
  await expect(b.getByTestId('form-dien').getByRole('alert')).toContainText('đã nhận đủ', { timeout: 10_000 })
})
