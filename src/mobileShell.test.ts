import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const raiz = path.resolve(__dirname, '..')
const doc = (p: string) => readFileSync(path.join(raiz, p), 'utf8')
const json = (p: string) => JSON.parse(doc(p))

function kichThuocPng(file: string): { w: number; h: number } {
  const b = readFileSync(path.join(raiz, file))
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  expect([...b.subarray(0, 8)]).toEqual(magic)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

const daTheoDoi = (p: string) =>
  execFileSync('git', ['ls-files', p], { cwd: raiz, encoding: 'utf8' }).trim()

const manifest = doc('mobile/android/app/src/main/AndroidManifest.xml')
const plist = doc('mobile/ios/App/App/Info.plist')
const goiRoot = json('package.json')
const goiMobile = json('mobile/package.json')
const mipmap = 'mobile/android/app/src/main/res/mipmap-xxxhdpi/'

describe('Capacitor project', () => {
  it('khai app id, tên app và webDir', () => {
    expect(json('mobile/capacitor.config.json')).toEqual({
      appId: 'com.notionray.app',
      appName: 'NotionRay',
      webDir: '../dist',
    })
  })

  it('Android đăng ký deep link notionray:// trong một intent-filter VIEW + BROWSABLE', () => {
    const filters = manifest.match(/<intent-filter[\s\S]*?<\/intent-filter>/g) ?? []
    const f = filters.find((x) => x.includes('android:scheme="notionray"'))
    expect(f).toBeDefined()
    expect(f).toContain('android.intent.action.VIEW')
    expect(f).toContain('android.intent.category.BROWSABLE')
    expect(f).toContain('android.intent.category.DEFAULT')
  })

  it('Android tắt sao lưu app: API key nằm trong bộ nhớ WebView', () => {
    const app = /<application\b[^>]*>/.exec(manifest)
    expect(app).not.toBeNull()
    expect(app![0]).toContain('android:allowBackup="false"')
  })

  it('iOS đăng ký scheme notionray trong CFBundleURLTypes', () => {
    const khoi = /<key>CFBundleURLSchemes<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist)
    expect(khoi).not.toBeNull()
    expect(khoi![1]).toContain('<string>notionray</string>')
    expect(plist).toContain('<string>com.notionray.app</string>')
  })

  it('phiên bản plugin trong mobile/ bằng root, CLI và nền tảng bằng core', () => {
    for (const ten of ['@capacitor/core', '@capacitor/app', '@capacitor/browser']) {
      expect(goiMobile.dependencies[ten]).toBe(goiRoot.dependencies[ten])
    }
    const core = goiRoot.dependencies['@capacitor/core']
    const moi = { ...goiMobile.dependencies, ...goiMobile.devDependencies }
    for (const ten of ['@capacitor/cli', '@capacitor/android', '@capacitor/ios']) {
      expect(moi[ten]).toBe(core)
    }
  })

  it('tài nguyên web được sao chép khi sync không bị theo dõi', () => {
    expect(daTheoDoi('mobile/android/app/src/main/assets/public')).toBe('')
    expect(daTheoDoi('mobile/ios/App/App/public')).toBe('')
  })

  it('icon launcher Android và iOS đúng kích thước', () => {
    expect(kichThuocPng(mipmap + 'ic_launcher.png')).toEqual({ w: 192, h: 192 })
    expect(kichThuocPng(mipmap + 'ic_launcher_round.png')).toEqual({ w: 192, h: 192 })
    expect(kichThuocPng(mipmap + 'ic_launcher_foreground.png')).toEqual({ w: 432, h: 432 })
    const ios = 'mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'
    expect(kichThuocPng(ios)).toEqual({ w: 1024, h: 1024 })
    // Colour type 6 (RGBA) or 4 (grey+alpha) would carry an alpha channel, which the App Store rejects.
    expect([2, 0]).toContain(readFileSync(path.join(raiz, ios))[25])
  })
})
