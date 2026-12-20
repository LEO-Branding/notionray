import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// WHY: react-force-graph-2d (48 KB gzip) and graphology must stay out of the eager
// bundle. bundleEntrySize.test.ts caps the eager chunks (see EAGER_GZIP_LIMIT there)
// and the remaining headroom is not enough for either package. DoThiCanvas.tsx
// and cumDoThi.ts live in the lazy chunk next to DoThiKhongGian.tsx, which only
// DoThiDialog may load, through import(). This static gate catches the mistake in <1 s
// instead of after a ~15 s CI build.
const SRC = join(__dirname, '..', '..')

function* moiFileTs(dir: string): Generator<string> {
  for (const ten of readdirSync(dir)) {
    const p = join(dir, ten)
    if (statSync(p).isDirectory()) yield* moiFileTs(p)
    else if (/\.(ts|tsx)$/.test(ten) && !/\.test\.(ts|tsx)$/.test(ten)) yield p
  }
}

// Every static way to load a module (the thing that would pull it into the eager chunk).
// Older single-pattern versions missed three forms, measured with probe files:
// `export { default } from './X'` (barrel re-export), `import x from './X.tsx'`
// (explicit suffix) and `import './X'` (side-effect). A dynamic `import(...)` does not
// match because it does not start the line, and that is the legitimate form.
const importTinh = (ten: string) =>
  new RegExp(String.raw`^\s*(?:import|export)\s(?:[^;'"]*?\sfrom\s+)?['"][^'"]*${ten}(?:\.tsx?)?['"]`, 'm')
const IMPORT_TINH_DOTHICANVAS = importTinh('DoThiCanvas')
const IMPORT_TINH_DOTHIKHONGGIAN = importTinh('DoThiKhongGian')
const IMPORT_TINH_DOTHICANVAS3D = importTinh('DoThiCanvas3D')

describe.each([
  ['DoThiCanvas', IMPORT_TINH_DOTHICANVAS],
  ['DoThiKhongGian', IMPORT_TINH_DOTHIKHONGGIAN],
  ['DoThiCanvas3D', IMPORT_TINH_DOTHICANVAS3D],
])('đối chứng của chính cái gate — %s', (ten, re) => {
  it('bắt mọi dạng nạp tĩnh, kể cả barrel re-export và đuôi .tsx', () => {
    for (const dong of [
      `import X from './${ten}'`,
      `import X from './${ten}.tsx'`,
      `import type { P } from './${ten}'`,
      `export { default } from './${ten}'`,
      `export * from './${ten}'`,
      `import './${ten}'`,
      `import X from '../DoThi/${ten}'`,
    ])
      expect(re.test(dong), dong).toBe(true)
  })
  it('KHÔNG bắt import động hay file khác', () => {
    for (const dong of [
      `const X = lazy(() => import('./${ten}'))`,
      `await import('./${ten}')`,
      "import { dungDuLieuDoThi } from './duLieuDoThi'",
      `import a from './a'
// from './${ten}'`,
    ])
      expect(re.test(dong), dong).toBe(false)
  })
  it('bắt import nhiều dòng', () => {
    expect(re.test(`import {
 a,
 b
} from './${ten}'`)).toBe(true)
  })
})

// Which file may import which package. Control cases below prove the matcher itself.
// `three` is matched as a whole name (no word or hyphen neighbour): `three/examples/...` counts,
// `three-forcegraph` (only reachable through react-force-graph-3d) does not count as `three`.
const THREE_VA_DONG_HO = /react-force-graph-3d|three-spritetext|(?<![\w-])three(?![\w-])/
const BANG_GOI = [
  { goi: /react-force-graph-2d/, chiDuocO: 'DoThiCanvas.tsx' },
  { goi: /graphology/, chiDuocO: 'cumDoThi.ts' },
  { goi: THREE_VA_DONG_HO, chiDuocO: 'DoThiCanvas3D.tsx' },
]
// Module paths never span lines: without \n in the exclusion a `from` in prose could pair with a
// quote lines later, and a word like `three` in a comment would count as an import.
const importGoi = (goi: RegExp) => {
  // Grouped: a top-level alternation inside `goi` would otherwise split the whole pattern.
  const g = String.raw`(?:${goi.source})`
  const p = String.raw`[^'"\n]*`
  return new RegExp(
    String.raw`from\s+['"]${p}${g}${p}['"]|import\(\s*['"]${p}${g}${p}['"]\s*\)|^\s*import\s+['"]${p}${g}`,
    'm',
  )
}

describe('importGoi — đối chứng', () => {
  it('bắt import tĩnh, import động, side-effect, và subpath', () => {
    const re = importGoi(/graphology/)
    for (const dong of [
      "import Graph from 'graphology'",
      "import louvain from 'graphology-communities-louvain'",
      "const m = await import('graphology')",
      "import 'graphology'",
    ])
      expect(re.test(dong), dong).toBe(true)
  })
  it('3D: bắt three, subpath, spritetext, react-force-graph-3d; không bắt three-forcegraph hay tên file', () => {
    const re = importGoi(THREE_VA_DONG_HO)
    for (const dong of [
      "import * as THREE from 'three'",
      "import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'",
      "import SpriteText from 'three-spritetext'",
      "import ForceGraph3D from 'react-force-graph-3d'",
      "const m = await import('three')",
      "import 'three'",
      "export { Vector3 } from 'three'",
    ])
      expect(re.test(dong), dong).toBe(true)
    for (const dong of [
      "import ThreeForceGraph from 'three-forcegraph'",
      "import { x } from './threeHelpers'",
      "import { y } from './cumDoThi'",
    ])
      expect(re.test(dong), dong).toBe(false)
  })
  it('KHÔNG bắt tên file chỉ chứa chữ ấy', () => {
    expect(importGoi(/graphology/).test("import { x } from './cumDoThi'")).toBe(false)
  })
})

describe('thư viện nặng chỉ sống trong chunk lazy', () => {
  for (const { goi, chiDuocO } of BANG_GOI) {
    it(`${goi.source} chỉ được import ở ${chiDuocO}`, () => {
      const re = importGoi(goi)
      const fileImport: string[] = []
      for (const p of moiFileTs(SRC)) {
        if (re.test(readFileSync(p, 'utf8'))) fileImport.push(p.slice(SRC.length + 1))
      }
      expect(fileImport).toEqual([join('components', 'DoThi', chiDuocO)])
    })
  }

  it('DoThiCanvas.tsx chỉ được import tĩnh bởi DoThiKhongGian.tsx', () => {
    const co: string[] = []
    for (const p of moiFileTs(SRC)) if (IMPORT_TINH_DOTHICANVAS.test(readFileSync(p, 'utf8'))) co.push(p.slice(SRC.length + 1))
    expect(co).toEqual([join('components', 'DoThi', 'DoThiKhongGian.tsx')])
  })

  it('DoThiCanvas3D không bao giờ import tĩnh (chỉ lazy(() => import()) trong DoThiKhongGian)', () => {
    for (const p of moiFileTs(SRC)) {
      expect(IMPORT_TINH_DOTHICANVAS3D.test(readFileSync(p, 'utf8')), `${p.slice(SRC.length + 1)} import tĩnh DoThiCanvas3D`).toBe(false)
    }
  })

  it('DoThiKhongGian không bao giờ import tĩnh (chỉ import() trong DoThiDialog)', () => {
    for (const p of moiFileTs(SRC)) {
      expect(IMPORT_TINH_DOTHIKHONGGIAN.test(readFileSync(p, 'utf8')), `${p.slice(SRC.length + 1)} import tĩnh DoThiKhongGian`).toBe(false)
    }
  })
})

// cumDoThi value-imports graphology, so only chunk-1 files may value-import it; `import type` is erased
// at build time and is fine anywhere (the eager shell reads CheDoCum that way).
// `[^;'"]` keeps the match inside one statement: this repo has no semicolons, so a bare `[^;]` ran across
// into the next import line.
const IMPORT_GIA_TRI_CUMDOTHI = /^\s*(?:import|export)\s(?!type\s)(?:[^;'"]*?\sfrom\s+)?['"][^'"]*cumDoThi(?:\.ts)?['"]/m
const FILE_CHUNK_1 = ['DoThiKhongGian.tsx', 'DoThiCanvas.tsx', 'DoThiCanvas3D.tsx'].map((f) => join('components', 'DoThi', f))

describe('IMPORT_GIA_TRI_CUMDOTHI — đối chứng', () => {
  it('bắt import giá trị, kể cả import lẫn type và re-export', () => {
    for (const dong of [
      "import { tinhCumTuDong } from './cumDoThi'",
      "import { a, type B } from './cumDoThi'",
      "export { tinhCumTuDong } from './cumDoThi'",
      "import './cumDoThi'",
    ])
      expect(IMPORT_GIA_TRI_CUMDOTHI.test(dong), dong).toBe(true)
  })
  it('KHÔNG bắt import type', () => {
    for (const dong of ["import type { CheDoCum } from './cumDoThi'", "import type KetQuaCum from './cumDoThi'"])
      expect(IMPORT_GIA_TRI_CUMDOTHI.test(dong), dong).toBe(false)
  })
})

describe('cumDoThi chỉ được import giá trị trong chunk lazy', () => {
  it('chỉ DoThiKhongGian.tsx, DoThiCanvas.tsx và DoThiCanvas3D.tsx', () => {
    const co: string[] = []
    for (const p of moiFileTs(SRC)) if (IMPORT_GIA_TRI_CUMDOTHI.test(readFileSync(p, 'utf8'))) co.push(p.slice(SRC.length + 1))
    expect(co.sort()).toEqual([...FILE_CHUNK_1].sort())
  })
})
