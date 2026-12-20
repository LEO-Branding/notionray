import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { KHOA_GOC_SERVER } from '../lib/gocServer'
import { reloadApp } from '../sync/reloadApp'
import { readSyncSettings } from '../sync/syncStore'
import type { CauNative } from './cau'
import DangNhapApp from './DangNhapApp'
import { datLaiPhienChoTest } from './phienDangNhapThietBi'

vi.mock('../sync/reloadApp', () => ({ reloadApp: vi.fn() }))

const DEVICE_CODE = 'a'.repeat(64)
const KEY = 'nk:u1:' + 'b'.repeat(64)

/** Cầu giả: mở trình duyệt xong là báo ngay "người dùng đã quay lại app" để vòng poll chạy liền. */
function cauGia(): CauNative {
  let nghe: ((deepLink: string | null) => void) | null = null
  return {
    moTrinhDuyet: async () => nghe?.('notionray://login'),
    dongTrinhDuyet: async () => {},
    ngheQuayLai(fn) {
      nghe = fn
      return () => { nghe = null }
    },
  }
}

function dungServerGia(poll: () => Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/api/health')) return new Response('{}', { status: 200 })
    if (url.endsWith('/api/device/start')) {
      return new Response(JSON.stringify({ deviceCode: DEVICE_CODE, userCode: 'ABCD-2345', hetHanSauMs: 600000 }), { status: 200 })
    }
    if (url.endsWith('/api/device/poll')) return poll()
    throw new Error('unexpected ' + url)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('DangNhapApp', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(reloadApp).mockClear()
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => 'android' })
  })
  afterEach(() => {
    datLaiPhienChoTest()
    vi.unstubAllGlobals()
  })

  describe('gốc server', () => {
    it.each(['api.example.com', 'ftp://x.example.com'])('%s → báo sai, không đụng localStorage', async (nhap) => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      render(<DangNhapApp cau={cauGia()} />)
      await userEvent.type(screen.getByTestId('goc-server'), nhap)
      await userEvent.click(screen.getByTestId('goc-server-luu'))
      expect(await screen.findByText(t('dongBo.app.gocSai'))).toBeInTheDocument()
      expect(localStorage.getItem(KHOA_GOC_SERVER)).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('health fetch bị từ chối → báo không tới được, không lưu', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
      render(<DangNhapApp cau={cauGia()} />)
      await userEvent.type(screen.getByTestId('goc-server'), 'https://api.example.com')
      await userEvent.click(screen.getByTestId('goc-server-luu'))
      expect(await screen.findByText(t('dongBo.app.gocKhongToi'))).toBeInTheDocument()
      expect(localStorage.getItem(KHOA_GOC_SERVER)).toBeNull()
      expect(vi.mocked(reloadApp)).not.toHaveBeenCalled()
    })

    it('health trả lỗi HTTP → báo không tới được, không lưu', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })))
      render(<DangNhapApp cau={cauGia()} />)
      await userEvent.type(screen.getByTestId('goc-server'), 'https://api.example.com')
      await userEvent.click(screen.getByTestId('goc-server-luu'))
      expect(await screen.findByText(t('dongBo.app.gocKhongToi'))).toBeInTheDocument()
      expect(localStorage.getItem(KHOA_GOC_SERVER)).toBeNull()
    })

    it('health 200 → lưu gốc đã chuẩn hoá rồi tải lại', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
      vi.stubGlobal('fetch', fetchMock)
      render(<DangNhapApp cau={cauGia()} />)
      await userEvent.type(screen.getByTestId('goc-server'), 'https://api.example.com/')
      await userEvent.click(screen.getByTestId('goc-server-luu'))
      await waitFor(() => expect(vi.mocked(reloadApp)).toHaveBeenCalledTimes(1))
      expect(localStorage.getItem(KHOA_GOC_SERVER)).toBe('https://api.example.com')
      expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.example.com/api/health')
    })

    it('chưa có gốc → chưa có nút đăng nhập trình duyệt', () => {
      render(<DangNhapApp cau={cauGia()} />)
      expect(screen.queryByTestId('dang-nhap-trinh-duyet')).toBeNull()
      expect(screen.getByTestId('dan-key')).toBeInTheDocument()
    })
  })

  describe('đăng nhập thiết bị', () => {
    beforeEach(() => localStorage.setItem(KHOA_GOC_SERVER, 'https://api.example.com'))

    it('san_sang → lưu key vào cài đặt sync rồi tải lại', async () => {
      dungServerGia(() => new Response(JSON.stringify({ trangThai: 'san_sang', key: KEY, label: 'NotionRay-Android' }), { status: 200 }))
      render(<DangNhapApp cau={cauGia()} />)
      expect(screen.getByTestId('goc-server')).toHaveValue('https://api.example.com')
      await userEvent.click(screen.getByTestId('dang-nhap-trinh-duyet'))
      await waitFor(() => expect(vi.mocked(reloadApp)).toHaveBeenCalledTimes(1))
      expect(readSyncSettings().apiKey).toBe(KEY)
      expect(readSyncSettings().apiKeyId).toBeNull()
    })

    it('404 → hiện thông điệp mã không còn, không lưu key', async () => {
      dungServerGia(() => new Response('', { status: 404 }))
      render(<DangNhapApp cau={cauGia()} />)
      await userEvent.click(screen.getByTestId('dang-nhap-trinh-duyet'))
      expect(await screen.findByText(t('dongBo.app.loi.ma-khong-con'))).toBeInTheDocument()
      expect(readSyncSettings().apiKey).toBeNull()
      expect(vi.mocked(reloadApp)).not.toHaveBeenCalled()
      expect(screen.getByText(t('dongBo.app.thuLai'))).toBeInTheDocument()
    })

    it('unmount giữa lúc chờ (popover Sync đóng) rồi mount lại: phiên vẫn chạy và hoàn tất', async () => {
      let daDuyet = false
      dungServerGia(() => new Response(JSON.stringify(daDuyet ? { trangThai: 'san_sang', key: KEY, label: 'NotionRay-Android' } : { trangThai: 'cho' }), { status: 200 }))
      let nghe: ((deepLink: string | null) => void) | null = null
      const cau: CauNative = {
        moTrinhDuyet: async () => {},
        dongTrinhDuyet: async () => {},
        ngheQuayLai(fn) {
          nghe = fn
          return () => { nghe = null }
        },
      }
      const lan1 = render(<DangNhapApp cau={cau} />)
      await userEvent.click(screen.getByTestId('dang-nhap-trinh-duyet'))
      expect(await screen.findByTestId('ma-thiet-bi')).toHaveTextContent('ABCD-2345')
      lan1.unmount()
      expect(nghe).not.toBeNull()
      render(<DangNhapApp cau={cauGia()} />)
      expect(screen.getByTestId('ma-thiet-bi')).toHaveTextContent('ABCD-2345')
      daDuyet = true
      nghe!('notionray://login')
      await waitFor(() => expect(vi.mocked(reloadApp)).toHaveBeenCalledTimes(1))
      expect(readSyncSettings().apiKey).toBe(KEY)
    })

    it('đang chờ → hiện mã thiết bị và link duyệt; Huỷ dừng vòng chờ', async () => {
      dungServerGia(() => new Response(JSON.stringify({ trangThai: 'cho' }), { status: 200 }))
      const cau: CauNative = { moTrinhDuyet: async () => {}, dongTrinhDuyet: async () => {}, ngheQuayLai: () => () => {} }
      render(<DangNhapApp cau={cau} />)
      await userEvent.click(screen.getByTestId('dang-nhap-trinh-duyet'))
      expect(await screen.findByTestId('ma-thiet-bi')).toHaveTextContent('ABCD-2345')
      expect(screen.getByRole('link', { name: t('dongBo.app.moLinkDuyet') })).toHaveAttribute(
        'href',
        'https://api.example.com/?thietBi=ABCD-2345&tuApp=1',
      )
      await userEvent.click(screen.getByTestId('dang-nhap-huy'))
      await waitFor(() => expect(screen.queryByTestId('ma-thiet-bi')).toBeNull())
      expect(screen.getByTestId('dang-nhap-trinh-duyet')).toBeInTheDocument()
      expect(vi.mocked(reloadApp)).not.toHaveBeenCalled()
    })
  })
})
