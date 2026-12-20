import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { reloadApp } from '../../sync/reloadApp'
import ManDangNhapDub from './ManDangNhapDub'

vi.mock('../../sync/reloadApp', () => ({ reloadApp: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
  vi.unstubAllEnvs()
})

describe('ManDangNhapDub', () => {
  describe('khi không có plugin đăng nhập', () => {
    beforeEach(() => {
      vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    })

    it('tiêu đề sản phẩm + ô dán key thay cho link', () => {
      render(<ManDangNhapDub returnTo="/dubbing" />)
      const man = screen.getByTestId('dub-dang-nhap')
      expect(man).toHaveTextContent('Lồng tiếng video YouTube')
      expect(man).toHaveTextContent('Dán link YouTube, chọn giọng, bấm một nút để nghe video bằng tiếng Việt.')
      expect(screen.getByTestId('dan-key')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Đăng nhập' })).toBeNull()
    })

    it('dán key đúng → quay về returnTo, không về app ghi chú', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"id":"u1"}', { status: 200 })))
      render(<ManDangNhapDub returnTo="/dubbing?v=abc123" />)
      await userEvent.type(screen.getByTestId('dan-key'), 'nk:u1:' + 'a'.repeat(64))
      await userEvent.click(screen.getByRole('button', { name: 'Dùng key này' }))
      await waitFor(() => expect(reloadApp).toHaveBeenCalledWith('/dubbing?v=abc123'))
    })
  })
})
