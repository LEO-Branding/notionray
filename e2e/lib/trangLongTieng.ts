import { randomBytes } from 'node:crypto'
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { wavThat } from './wav'

// YouTube ids are 11 chars of [A-Za-z0-9_-]; a random one per run keeps dub rows of earlier runs on a persistent stack apart.
export const videoNgauNhien = () => randomBytes(8).toString('base64url').slice(0, 11)

const mocGio = (ms: number) => {
  const giay = ms / 1000
  return `${String(Math.floor(giay / 60)).padStart(2, '0')}:${(giay % 60).toFixed(1).padStart(4, '0')}`
}

/** `msMoiCau` is the length of each of the two subtitle rows; the dub segments stay 2 s each. */
export async function taoTrangCoLongTieng(request: APIRequestContext, baseURL: string, key: string, video: string, tieuDe: string, msMoiCau = 2000): Promise<string> {
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }
  const fence = '```youtube\n' + JSON.stringify({ url: `https://youtu.be/${video}`, videoId: video }) + '\n```\n'
  const bang = '## Phụ đề\n\n| Thời gian | Gốc | Tiếng Việt |\n| --- | --- | --- |\n'
    + `| ${mocGio(0)}–${mocGio(msMoiCau)} | Hello. | Xin chào ${randomBytes(6).toString('hex')}. |\n`
    + `| ${mocGio(msMoiCau)}–${mocGio(2 * msMoiCau)} | Bye. | Tạm biệt. |\n`
  const tao = await request.post(`${baseURL}/api/agent/pages`, { headers: json, data: { title: tieuDe, markdown: fence + bang } })
  expect(tao.status()).toBe(201)
  const { id: pageId } = await tao.json()

  // Random first samples: sha256 dedupe would otherwise answer `200 trung` with a sprite an earlier run owns.
  const wav = wavThat(4000, 440)
  randomBytes(16).copy(wav, 44)
  const up = await request.post(`${baseURL}/api/files?name=${video}.wav`, { headers: { ...auth, 'content-type': 'audio/wav' }, data: wav })
  expect(up.status()).toBe(201)
  const fileId = (await up.json()).id as string

  const dubtrack = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
    videoId: video, giong: 'alloy', taoLuc: new Date().toISOString(),
    files: [{ id: fileId, url: `/api/files/${fileId}`, ms: 4000 }],
    segments: [
      { i: 0, file: 0, offset: 0, dur: 2000, playStart: 0, playDur: 2000 },
      { i: 1, file: 0, offset: 2000, dur: 2000, playStart: 2000, playDur: 2000 },
    ],
  }) + '\n```\n'
  const t = await request.post(`${baseURL}/api/agent/tasks`, { headers: json, data: { loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: video, giong: 'alloy' } } })
  expect(t.status()).toBe(201)
  const { id: taskId } = await t.json()
  expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/nhan`, { headers: auth })).status()).toBe(200)
  expect((await request.post(`${baseURL}/api/agent/tasks/${taskId}/xong`, { headers: json, data: { markdown: dubtrack } })).status()).toBe(200)
  return pageId as string
}

// Dub on and the fake player PLAYING, the bar not asked for yet.
export async function batLongTiengVaPhat(page: Page): Promise<void> {
  const toggle = page.getByTestId('youtube-nghe-long-tieng')
  await expect(toggle).toBeEnabled({ timeout: 20_000 })
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(page.getByTestId('youtube-dang-tai-am')).toHaveCount(0, { timeout: 15_000 })
  await page.evaluate(() => (window as unknown as { __ytGia: { phat: (i: number) => void } }).__ytGia.phat(0))
}

// `phat-nen-phat` is visible before the bar's first report, so wait for a settled state: playing, or sound blocked.
export async function doiThanhOnDinh(page: Page): Promise<void> {
  const bamNghe = page.getByTestId('phat-nen-bam-nghe')
  const dangPhat = page.getByTestId('phat-nen-phat').filter({ hasText: 'Tạm dừng' })
  await expect(dangPhat.or(bamNghe)).toBeVisible({ timeout: 15_000 })
  if (await bamNghe.isVisible()) await bamNghe.click()
  await expect(dangPhat).toBeVisible()
}

// Dub on, fake player playing, then the block's own hand-off button.
export async function giaoChoThanhDuoi(page: Page): Promise<void> {
  await batLongTiengVaPhat(page)
  await page.getByTestId('youtube-phat-nen').click()
  await expect(page.getByTestId('phat-nen')).toBeVisible()
  await expect(page.getByTestId('youtube-dang-phat-nen')).toBeVisible()
  await doiThanhOnDinh(page)
}
