import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const raiz = path.resolve(__dirname, '..')
const doc = (p: string) => readFileSync(path.join(raiz, p), 'utf8')

function kichThuocPng(file: string): { w: number; h: number } {
  const b = readFileSync(path.join(raiz, file))
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  expect([...b.subarray(0, 8)]).toEqual(magic)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

const css = doc('src/index.css')
const bgSang = /:root\s*\{[^}]*?--bg:\s*(#[0-9a-fA-F]+)/.exec(css)![1]
const bgToi = /:root\[data-theme='dark'\]\s*\{[^}]*?--bg:\s*(#[0-9a-fA-F]+)/.exec(css)![1]
const manifest = JSON.parse(doc('public/manifest.webmanifest'))
const html = doc('index.html')

describe('web app manifest', () => {
  it('khai tên, phạm vi và chế độ hiển thị', () => {
    expect(manifest.name).toBe('NotionRay')
    expect(manifest.short_name).toBe('NotionRay')
    expect(manifest.start_url).toBe('/')
    expect(manifest.scope).toBe('/')
    expect(manifest.display).toBe('standalone')
  })

  it('màu nền và theme khớp --bg sáng của index.css', () => {
    expect(manifest.background_color).toBe(bgSang)
    expect(manifest.theme_color).toBe(bgSang)
  })

  it('có đúng ba icon, file tồn tại và đúng kích thước', () => {
    expect(manifest.icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ])
    for (const i of manifest.icons) {
      const file = 'public' + i.src
      expect(existsSync(path.join(raiz, file))).toBe(true)
      const { w, h } = kichThuocPng(file)
      expect(`${w}x${h}`).toBe(i.sizes)
    }
  })

  it('apple-touch-icon là 180x180', () => {
    expect(kichThuocPng('public/apple-touch-icon.png')).toEqual({ w: 180, h: 180 })
  })
})

describe('index.html — PWA', () => {
  it('liên kết manifest, apple-touch-icon và theme-color theo scheme', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />')
    expect(html).toContain(`<meta name="theme-color" media="(prefers-color-scheme: light)" content="${bgSang}" />`)
    expect(html).toContain(`<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${bgToi}" />`)
  })

  it('favicon.svg không còn logo Vite', () => {
    const svg = doc('public/favicon.svg')
    expect(svg).not.toContain('#863bff')
    expect(svg).toContain('viewBox="0 0 512 512"')
  })
})
