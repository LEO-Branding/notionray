import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

// Static specifiers only: `import('…')` is a chunk boundary and is exactly how the
// signed-in part is meant to be reached, so it must not count as an edge.
const SPEC_RE = /(?:from|import)\s*['"]([^'"]+)['"]/g
const DUOI = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']

function giaiQuyet(tuFile: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(tuFile), spec)
  for (const d of DUOI) {
    const p = base + d
    if (existsSync(p) && statSync(p).isFile()) return p
  }
  return null
}

function duyet(goc: string): { files: Set<string>; goiTen: Set<string> } {
  const files = new Set<string>()
  const goiTen = new Set<string>()
  const hangDoi = [goc]
  while (hangDoi.length > 0) {
    const file = hangDoi.pop() as string
    if (files.has(file)) continue
    files.add(file)
    if (!/\.tsx?$/.test(file)) continue
    for (const m of readFileSync(file, 'utf8').matchAll(SPEC_RE)) {
      goiTen.add(m[1])
      const tiep = giaiQuyet(file, m[1])
      if (tiep !== null) hangDoi.push(tiep)
    }
  }
  return { files, goiTen }
}

const rel = (f: string) => path.relative(SRC, f).replace(/\\/g, '/')

describe('cách ly bundle của AppDub', () => {
  it('closure tĩnh của AppDub.tsx không chạm collab/, Editor.tsx, blocknote/schema.ts, AppDubDangNhap, @blocknote/*', () => {
    const { files, goiTen } = duyet(path.join(SRC, 'components/dubbing/app/AppDub.tsx'))
    const cham = [...files]
      .map(rel)
      .filter(
        (r) =>
          r.startsWith('collab/') ||
          r === 'components/Editor.tsx' ||
          r === 'blocknote/schema.ts' ||
          r === 'components/dubbing/app/AppDubDangNhap.tsx',
      )
    const goi = [...goiTen].filter((s) => s.startsWith('@blocknote/'))
    expect([...cham, ...goi], `AppDub kéo vào bundle khách: ${[...cham, ...goi].join(', ')}`).toEqual([])
  })

  it('đối chứng: closure của AppDub.tsx chứa màn demo của khách (walker không xanh rỗng)', () => {
    const { files } = duyet(path.join(SRC, 'components/dubbing/app/AppDub.tsx'))
    const rels = [...files].map(rel)
    expect(rels).toContain('components/dubbing/app/ManXemDemo.tsx')
    expect(rels).toContain('components/dubbing/app/LuoiDemo.tsx')
  })

  it('đối chứng: closure của AppDubDangNhap.tsx chạm collab/hooks.ts (walker không xanh rỗng)', () => {
    const { files } = duyet(path.join(SRC, 'components/dubbing/app/AppDubDangNhap.tsx'))
    expect([...files].map(rel)).toContain('collab/hooks.ts')
  })

  it('no auto-run remains: the pending-intent module is gone and no src file mentions it', () => {
    // Names are built from fragments so this file does not match itself.
    const moduleName = ['tuDong', 'Pending'].join('')
    const mentions = [['Pending', 'TuDong'].join(''), ['batDau', 'TuDong'].join(''), moduleName]
    expect(existsSync(path.join(SRC, 'blocknote/blocks/youtube', moduleName + '.ts'))).toBe(false)
    const hits: string[] = []
    const quet = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const f = path.join(dir, e.name)
        if (e.isDirectory()) quet(f)
        else if (/\.tsx?$/.test(e.name)) {
          const nd = readFileSync(f, 'utf8')
          if (mentions.some((m) => nd.includes(m))) hits.push(rel(f))
        }
      }
    }
    quet(SRC)
    expect(hits).toEqual([])
  })
})
