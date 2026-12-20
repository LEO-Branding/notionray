import { describe, expect, it } from 'vitest'
import { isSafeBlockUrl } from './safeUrl'

// The allowlist has two consumers (imported block URLs in persistence/storage
// and the prompt card's thumbnail). Their tests cover their own wiring; this
// file pins the rule itself so a change here is caught even if both callers
// happen to test the same handful of values.
describe('isSafeBlockUrl', () => {
  it.each([
    ['https', 'https://example.com/a.png'],
    ['http', 'http://example.com/a.png'],
    ['mailto', 'mailto:ai-do@example.com'],
    ['relative path', '/api/files/abc'],
    ['relative path with a colon later in it', 'thu-muc/ten:la.pdf'],
    ['empty (BlockNote "no file yet" sentinel)', ''],
    ['data:image/png', 'data:image/png;base64,iVBORw0KGgo='],
    ['data:image/jpeg', 'data:image/jpeg;base64,AAAA'],
    ['scheme in upper case', 'HTTPS://example.com/'],
  ])('accepts %s', (_ten, url) => {
    expect(isSafeBlockUrl(url)).toBe(true)
  })

  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['javascript: with mixed case', 'JaVaScRiPt:alert(1)'],
    ['javascript: with leading spaces', '   javascript:alert(1)'],
    ['javascript: with a tab inside the scheme', `java${String.fromCharCode(9)}script:alert(1)`],
    ['javascript: with a newline inside the scheme', `java${String.fromCharCode(10)}script:alert(1)`],
    ['javascript: with a NUL inside the scheme', `java${String.fromCharCode(0)}script:alert(1)`],
    ['javascript: with DEL inside the scheme', `java${String.fromCharCode(0x7f)}script:alert(1)`],
    ['vbscript:', 'vbscript:msgbox(1)'],
    ['data:text/html', 'data:text/html;base64,PHNjcmlwdD4='],
    ['data:image/svg+xml', 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pg=='],
    ['data:image/svg+xml not base64', 'data:image/svg+xml,%3Csvg onload=%22alert(1)%22%3E'],
    ['data:image/svg%2bxml (percent-encoded +)', 'data:image/svg%2bxml,%3Csvg%3E'],
    ['data:image/svg without +xml', 'data:image/svg,%3Csvg%3E'],
    ['DATA:IMAGE/SVG+XML upper case', 'DATA:IMAGE/SVG+XML,%3Csvg%3E'],
    ['data: with no mediatype', 'data:,hello'],
    ['file:', 'file:///C:/Windows/win.ini'],
    ['blob:', 'blob:https://example.com/uuid'],
    ['ftp:', 'ftp://example.com/a.png'],
  ])('rejects %s', (_ten, url) => {
    expect(isSafeBlockUrl(url)).toBe(false)
  })

  it('is an allowlist: an unknown scheme is rejected even when it looks harmless', () => {
    expect(isSafeBlockUrl('gopher://example.com/')).toBe(false)
    expect(isSafeBlockUrl('x-unknown:abc')).toBe(false)
  })
})
