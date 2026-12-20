import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as Y from 'yjs'
import { installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { dungNgonNgu } from '../test/ngonNgu'
import { napNgonNgu } from '../i18n/dich'
import { CAC_VUNG_CONG_KHAI } from '../i18n/vungCongKhai'
import PublicPage from './PublicPage'

vi.mock('../components/Editor', () => ({ default: () => <div data-testid="editor-gia" /> }))
vi.mock('./PublicToc', () => ({ default: () => <div data-testid="public-toc-gia" /> }))

installDefaultMatchMedia()

// Khoá catalog thô có dạng vung.nhom.ten; chữ người dùng không khớp mẫu này.
const KHOA_THO = /\b(congKhai|chung|dongBo|loiServer)\.[A-Za-z]/

function loiHttp(status: number, than: unknown = {}) {
  return { ok: false, status, json: async () => than } as unknown as Response
}

function traLoi() {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      title: 'Chapter 1',
      icon: null,
      dataBase64: btoa(String.fromCharCode(...Y.encodeStateAsUpdate(new Y.Doc()))),
      pageId: 'child',
      rootPageId: 'root',
      rootTitle: 'Handbook',
      children: [{ id: 'c1', title: '', icon: null }],
      links: {},
      layout: 'note',
      accent: null,
    }),
  } as unknown as Response
}

beforeEach(async () => {
  // Đúng như entry /p/: chỉ hai vùng, không có chung/dongBo.
  await napNgonNgu('en', CAC_VUNG_CONG_KHAI)
})
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await dungNgonNgu('vi')
})

describe('PublicPage chỉ nạp vùng congKhai + loiServer', () => {
  it.each([
    ['trang đọc được', () => traLoi(), 'child'],
    ['404', () => loiHttp(404, { error: 'khong-co' }), null],
    ['chưa đồng bộ', () => loiHttp(404, { error: 'chua-dong-bo' }), null],
    ['lỗi 500', () => loiHttp(500), null],
  ] as const)('%s không lộ khoá catalog thô', async (_ten, phanHoi, pageId) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(phanHoi()))
    const { container } = render(<PublicPage slug="x" pageId={pageId} />)
    if (pageId) await screen.findByTestId('editor-gia')
    else await screen.findByTestId(/public-(not-found|chua-dong-bo|error)/)
    expect(container.textContent).not.toMatch(KHOA_THO)
    expect(container.textContent?.length).toBeGreaterThan(10)
  })

  it('thư viện phát hiện hoạt động: thiếu vùng thì khoá thô lộ ra', async () => {
    await napNgonNgu('en', { loiServer: CAC_VUNG_CONG_KHAI.loiServer })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(loiHttp(404, { error: 'khong-co' })))
    const { container } = render(<PublicPage slug="x" pageId={null} />)
    await screen.findByTestId('public-not-found')
    expect(container.textContent).toMatch(KHOA_THO)
  })
})
