// Run after changing public/favicon.svg (node mobile/scripts/taoIconNative.mjs); the PNGs are committed.
// Each target keeps the pixel size it already has: the size is read from the PNG header.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const android = path.join(goc, 'mobile/android/app/src/main/res')
const ios = path.join(goc, 'mobile/ios/App/App/Assets.xcassets')
const NEN = '#191919'

const dataUrl = (svg) => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
const favicon = dataUrl(readFileSync(path.join(goc, 'public/favicon.svg'), 'utf8'))
// The adaptive icon draws its own background colour, so the foreground layer is the mark alone.
const maskable = readFileSync(path.join(goc, 'tools/brand/icon-maskable.svg'), 'utf8')
const khongNen = maskable.replace(/<rect[^>]*\/>/, '')
if (khongNen === maskable) throw new Error('icon-maskable.svg: no <rect> background to strip')
const dau = dataUrl(khongNen)

function pngTrong(thuMuc, khop) {
  return readdirSync(thuMuc, { recursive: true })
    .map((f) => path.join(thuMuc, f))
    .filter((f) => statSync(f).isFile() && f.endsWith('.png') && khop(path.basename(f), f))
}

const kichThuoc = (file) => {
  const b = readFileSync(file)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

// [file, html body, omitBackground]
const muc = []
const anh = (src, n, kieu = '') => `<img src="${src}" width="${n}" height="${n}" style="display:block;${kieu}">`

for (const f of pngTrong(android, (ten) => /^ic_launcher(_round)?\.png$/.test(ten))) {
  const { w } = kichThuoc(f)
  const tron = f.endsWith('_round.png') ? 'border-radius:50%;overflow:hidden;' : ''
  muc.push([f, w, w, `<div style="width:${w}px;height:${w}px;${tron}">${anh(favicon, w)}</div>`, true])
}
for (const f of pngTrong(android, (ten) => ten === 'ic_launcher_foreground.png')) {
  const { w } = kichThuoc(f)
  // The maskable glyph already sits inside the adaptive-icon safe zone, so it fills the canvas.
  muc.push([f, w, w, anh(dau, w), true])
}
// iOS rounds the corners itself and rejects transparency, so the icon is a full-bleed square.
for (const f of pngTrong(path.join(ios, 'AppIcon.appiconset'), () => true)) {
  const { w } = kichThuoc(f)
  muc.push([f, w, w, `<div style="width:${w}px;height:${w}px;background:${NEN}">${anh(favicon, w)}</div>`, false])
}
const splash = (ten, f) => ten.startsWith('splash') && f.includes(path.sep)
for (const f of [...pngTrong(android, splash), ...pngTrong(path.join(ios, 'Splash.imageset'), splash)]) {
  const { w, h } = kichThuoc(f)
  const n = Math.round(Math.min(w, h) * 0.25)
  muc.push([f, w, h, `<div style="display:flex;align-items:center;justify-content:center;width:${w}px;height:${h}px;background:${NEN}">${anh(favicon, n)}</div>`, false])
}

const browser = await chromium.launch()
try {
  for (const [file, w, h, body, trongSuot] of muc) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    await page.setContent(`<style>html,body{margin:0}</style>${body}`)
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: w, height: h }, omitBackground: trongSuot })
    await page.close()
  }
} finally {
  await browser.close()
}
console.log(`rendered ${muc.length} PNGs`)
