// Run once after changing an SVG source (node tools/brand/taoIcon.mjs); the PNGs are committed.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const favicon = path.join(goc, 'public/favicon.svg')
const maskable = path.join(goc, 'tools/brand/icon-maskable.svg')

// apple-touch-icon uses the full-bleed source because iOS rounds the corners itself.
const muc = [
  [favicon, 192, 'public/icons/icon-192.png'],
  [favicon, 512, 'public/icons/icon-512.png'],
  [maskable, 512, 'public/icons/icon-maskable-512.png'],
  [maskable, 180, 'public/apple-touch-icon.png'],
]

const browser = await chromium.launch()
try {
  for (const [nguon, n, dich] of muc) {
    const svg = readFileSync(nguon, 'utf8')
    const url = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
    const page = await browser.newPage({ viewport: { width: n, height: n } })
    await page.setContent(`<style>body{margin:0}</style><img src="${url}" width="${n}" height="${n}" style="display:block">`)
    await page.screenshot({ path: path.join(goc, dich), clip: { x: 0, y: 0, width: n, height: n }, omitBackground: true })
    await page.close()
  }
} finally {
  await browser.close()
}
