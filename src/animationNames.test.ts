import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type AtRule } from 'postcss'
import { describe, expect, it } from 'vitest'

// Animation gọi một keyframes SAI TÊN không phải lỗi cú pháp —
// hoạt ảnh chỉ im lặng không chạy. Tên khai (@keyframes, index.css) và tên
// gọi (animation/animation-name, App.css + index.css) là hai file khác nhau,
// review từng file không thấy lệch. Gate khoá hai chiều: gọi tên chưa khai
// (chết im lặng) VÀ khai tên không ai gọi (keyframes mồ côi).
// Phạm vi: CSS thủ công của app. codeBlock.css/blocknote-overrides.css có hệ
// keyframes riêng của thư viện — ngoài phạm vi, đừng gộp vào kẻo false positive.
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url))
const files = ['index.css', 'App.css'].map((f) =>
  postcss.parse(readFileSync(path.join(SRC_DIR, f), 'utf8')),
)

const daKhai = new Set<string>()
for (const root of files) {
  root.walkAtRules('keyframes', (at: AtRule) => { daKhai.add(at.params.trim()) })
}

// Từ khoá hợp lệ trong shorthand `animation` — KHÔNG phải tên keyframes.
const KEYWORDS = new Set([
  'none', 'infinite', 'linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out',
  'both', 'forwards', 'backwards', 'normal', 'reverse', 'alternate',
  'alternate-reverse', 'running', 'paused', 'step-start', 'step-end',
  'inherit', 'initial', 'unset', 'revert',
])

const duocGoi = new Set<string>()
for (const root of files) {
  root.walkDecls(/^animation(-name)?$/, (d) => {
    // Bỏ phần hàm (var(), cubic-bezier()) rồi nhặt CSS ident đầy đủ (chữ hoa,
    // số, gạch dưới đều hợp lệ trong tên keyframes) — KHÔNG giới hạn chữ
    // thường-gạch như trước, kẻo typo đổi hoa/thêm số lọt qua gate im lặng.
    // Ident bắt đầu bằng chữ số (duration như 120ms) tự động rớt vì lớp ký
    // tự mở đầu không chứa \d.
    const khongHam = d.value.replace(/[a-z-]+\([^)]*\)/g, ' ')
    for (const m of khongHam.matchAll(/(?<![\w-])-?[A-Za-z_][\w-]*(?![\w-(])/g)) {
      if (!KEYWORDS.has(m[0])) duocGoi.add(m[0])
    }
  })
}

describe('keyframes — tên gọi và tên khai phải khớp nhau (liên-file)', () => {
  it('tiền đề: có khai và có gọi', () => {
    expect(daKhai.size).toBeGreaterThan(0)
    expect(duocGoi.size).toBeGreaterThan(0)
  })
  it('mọi tên được animation gọi đều đã khai @keyframes', () => {
    expect([...duocGoi].filter((n) => !daKhai.has(n)).sort()).toEqual([])
  })
  it('không có @keyframes mồ côi (khai mà không ai gọi)', () => {
    expect([...daKhai].filter((n) => !duocGoi.has(n)).sort()).toEqual([])
  })
})
