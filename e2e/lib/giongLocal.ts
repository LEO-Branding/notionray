import type { APIRequestContext } from '@playwright/test'
import { layKeyAdmin } from './dangNhap'

/** Optgroup label of the local voices in every voice picker (src/i18n/vi/editor.ts `nhomGiong.local`). */
export const NHAN_NHOM_LOCAL = 'Giọng local (VieNeu)'

/**
 * The ONLY local voices any scenario registers. An ordinary user may dub only with a local voice, and the worker
 * normally pushes this list. `PUT /api/agent/giong-local` replaces the WHOLE global list, so every caller sends
 * this exact list: two scenarios never fight over it, and a re-run changes nothing. Keep it at three or more:
 * S18 spends the daily cap with two voices other than the default one.
 */
export const GIONG_LOCAL_E2E = [
  { id: 'local:e2e-mai', ten: 'Mai (e2e)', moTa: 'Fixture voice for the Level 4 scenarios' },
  { id: 'local:e2e-nam', ten: 'Nam (e2e)', moTa: 'Fixture voice for the Level 4 scenarios' },
  { id: 'local:e2e-lan', ten: 'Lan (e2e)', moTa: 'Fixture voice for the Level 4 scenarios' },
] as const

/** Registers {@link GIONG_LOCAL_E2E} with the shared admin key (no page needed). Call before a plain user opens /dubbing. */
export async function datGiongLocalE2E(request: APIRequestContext, baseURL: string | undefined): Promise<void> {
  const res = await request.put(`${baseURL}/api/agent/giong-local`, {
    headers: { authorization: `Bearer ${layKeyAdmin()}`, 'content-type': 'application/json' },
    data: { giong: GIONG_LOCAL_E2E },
  })
  if (res.status() !== 200) throw new Error(`e2e: PUT /api/agent/giong-local → ${res.status()}`)
}
