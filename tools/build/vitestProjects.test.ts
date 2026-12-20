import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { configDefaults } from 'vitest/config'
import config from '../../vite.config.js'

// WHY test này tồn tại: `globalSetup` build lại `dist/` (~15-17s) cho MỌI file
// test của project mang nó. Chỉ 3/50 file cần dist, nên nó phải được khoanh vào
// đúng 3 file đó. Nếu ai đó gộp lại, vòng lặp TDD lập tức đắt trở lại mà không
// có gì báo.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Ba file test ĐỌC `dist/` nên bắt buộc phải chạy sau một lần build. */
const DIST_TEST_FILES = [
  'src/bundleEntrySize.test.ts',
  'src/publicEntrySize.test.ts',
  'src/blocknote/codeBlockLanguages.test.tsx',
]

interface ProjectShape {
  test: { name: string; include?: string[]; exclude?: string[]; globalSetup?: string }
}

function projects(): ProjectShape[] {
  return (config as unknown as { test: { projects: ProjectShape[] } }).test.projects
}

function projectNamed(name: string): ProjectShape {
  const found = projects().find((p) => p.test.name === name)
  if (!found) throw new Error(`Không có project vitest tên "${name}"`)
  return found
}

/** Mọi file test dưới src/ VÀ tools/, đường dẫn tương đối repo root, dùng dấu '/'. */
function allTestFiles(): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.test\.tsx?$/.test(entry.name))
        out.push(path.relative(REPO_ROOT, full).split(path.sep).join('/'))
    }
  }
  walk(path.join(REPO_ROOT, 'src'))
  walk(path.join(REPO_ROOT, 'tools'))
  return out
}

describe('cấu hình project của vitest', () => {
  it('có đúng sáu project: app, dist, harness, server, mcp, nhap', () => {
    // `nhap` (script nhập export Notion) phủ `scripts/nhap-notion/**`
    // — KHÔNG mang globalSetup, không đọc `dist/`, nên không phá WHY ở đầu
    // file: nó không cần nằm trong project `dist`. `mcp` (gói publishable
    // `notionray-mcp`) cùng lý do: chỉ gọi HTTPS giả lập, không
    // đọc `dist/` của app.
    expect(projects().map((p) => p.test.name)).toEqual(['app', 'dist', 'harness', 'server', 'mcp', 'nhap'])
  })

  it('project `app` KHÔNG mang globalSetup (đó là cả điểm của việc tách)', () => {
    expect(projectNamed('app').test.globalSetup).toBeUndefined()
  })

  it('project `dist` mang globalSetup và chỉ gồm đúng các file cần dist', () => {
    const dist = projectNamed('dist').test
    expect(dist.globalSetup).toBe('./src/test/globalSetupDist.ts')
    expect(dist.include).toEqual(DIST_TEST_FILES)
  })

  it('project `app` loại trừ DEFAULT exclude của vitest CỘNG các file thuộc project `dist`', () => {
    // Trước P4b `exclude` THAY THẾ default — vô hại tới khi ai nới `include`
    // (vd thêm 'src/**/*.bench.ts') và bất ngờ chạy cả node_modules/dist.
    const exclude = projectNamed('app').test.exclude ?? []
    for (const f of DIST_TEST_FILES) expect(exclude).toContain(f)
    expect(exclude).toEqual(expect.arrayContaining([...configDefaults.exclude]))
  })

  // Guard chống lệch: file test nào NHẮC TỚI ensureFreshDistBuild (bất kể đường
  // import: 'test/ensureFreshDistBuild', './ensureFreshDistBuild', ...) đều phải
  // nằm trong project `dist` — kể cả khi nó ở tools/ (project harness không có
  // globalSetup nên một test đọc dist ở đó cũng assert trên bundle cũ).
  it('mọi file test nhắc tới ensureFreshDistBuild đều nằm trong project `dist`', () => {
    const SELF = 'tools/build/vitestProjects.test.ts' // file này chứa chuỗi đó trong chính guard
    const dungDist = allTestFiles()
      .filter((rel) => rel !== SELF)
      .filter((rel) => readFileSync(path.join(REPO_ROOT, rel), 'utf8').includes('ensureFreshDistBuild'))
    expect(dungDist.sort()).toEqual([...DIST_TEST_FILES].sort())
  })
})
