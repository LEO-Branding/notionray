// server/src/frontMatterBai.ts
//
// Front matter that the workflow's viet-bai agent puts before the article: the agent cannot
// write page meta itself, so /xong reads the title and SEO from this block.
// Only a block opening on the first non-blank line counts; a later `---` line is a
// markdown rule inside the article. Limits mirror the page meta limits so an
// accepted value never fails the meta write.
import { TRAN_SEO_MANG, TRAN_SEO_MO_TA, TRAN_SEO_MUC, TRAN_SEO_TITLE, TRAN_TITLE } from './agentApi.js'

export type MetaBai = { title?: string; seo: { title?: string; description?: string; tuKhoa?: string[]; tags?: string[] } }

// YAML-trained models quote values that contain `:` (common in titles); one matching pair is syntax, not content.
const boNgoac = (v: string): string =>
  v.length >= 2 && (v[0] === '"' || v[0] === "'") && v[v.length - 1] === v[0] ? v.slice(1, -1).trim() : v

const chuoi = (v: string, tran: number): string | undefined => {
  const s = boNgoac(v)
  return s.length > 0 && s.length <= tran ? s : undefined
}

// A line inside the block: blank or `key: value`. Anything else means the closing `---` is missing
// and a later `---` is a rule inside the article, which must not be eaten as front matter.
const laDongKhoa = (d: string): boolean => d.trim() === '' || /^[A-Za-z_][A-Za-z0-9_]*\s*:/.test(d)

function mang(v: string): string[] | undefined {
  let goc: unknown
  try {
    goc = JSON.parse(v)
  } catch {
    return undefined
  }
  if (!Array.isArray(goc) || goc.length > TRAN_SEO_MANG || !goc.every((m) => typeof m === 'string')) return undefined
  const muc = (goc as string[]).map((m) => m.trim())
  return muc.every((m) => m.length > 0 && m.length <= TRAN_SEO_MUC) ? muc : undefined
}

export function tachFrontMatter(markdown: string): { meta: MetaBai; baiViet: string; canhBao: string[] } {
  const khong = { meta: { seo: {} }, baiViet: markdown, canhBao: [] as string[] }
  // LLM output often starts with a BOM or a blank line; the block still counts as the first thing.
  const goc = (markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown).replace(/^(?:[ \t]*\r?\n)+/, '')
  const dong = goc.split('\n').map((d) => d.replace(/\r$/, ''))
  if (dong[0]?.trimEnd() !== '---') return khong
  let cuoi = -1
  for (let i = 1; i < dong.length; i++) {
    if (dong[i].trimEnd() === '---') {
      cuoi = i
      break
    }
    if (!laDongKhoa(dong[i])) break
  }
  if (cuoi === -1) return { ...khong, canhBao: ['front_matter_unterminated'] }

  const meta: MetaBai = { seo: {} }
  const canhBao: string[] = []
  for (const d of dong.slice(1, cuoi)) {
    const hai = d.indexOf(':')
    if (hai === -1) continue
    const khoa = d.slice(0, hai).trim()
    const giaTri = d.slice(hai + 1).trim()
    let ok = true
    switch (khoa) {
      case 'tieu_de': ok = (meta.title = chuoi(giaTri, TRAN_TITLE)) !== undefined; break
      case 'seo_title': ok = (meta.seo.title = chuoi(giaTri, TRAN_SEO_TITLE)) !== undefined; break
      case 'seo_description': ok = (meta.seo.description = chuoi(giaTri, TRAN_SEO_MO_TA)) !== undefined; break
      case 'tu_khoa': ok = (meta.seo.tuKhoa = mang(giaTri)) !== undefined; break
      case 'tags': ok = (meta.seo.tags = mang(giaTri)) !== undefined; break
      default: continue
    }
    if (!ok) canhBao.push(`front_matter_${khoa}_invalid`)
  }
  // Drop keys an invalid value left as explicit `undefined`, so callers can spread `seo`.
  if (meta.title === undefined) delete meta.title
  for (const k of Object.keys(meta.seo) as (keyof MetaBai['seo'])[]) if (meta.seo[k] === undefined) delete meta.seo[k]

  const sau = goc.split('\n').slice(cuoi + 1)
  while (sau.length > 0 && sau[0].trim() === '') sau.shift()
  return { meta, baiViet: sau.join('\n'), canhBao }
}
