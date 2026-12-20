import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import PanelChiaSe, { type PanelChiaSeProps, type TabChiaSe } from './PanelChiaSe'
import type { PageLayout } from '../collab/workspace'
import { setTenCotHienTai } from '../blocknote/cot/cotContext'
import { CAU_HINH_RONG, type CauHinhCot, type LuatMau } from '../blocknote/cot/cotModel'

// Giữ phần thật (PublicLinkError, laLinkDaBienMat) — mock lại hàm thuần chỉ
// tạo cơ hội cho hai bản định nghĩa lệch nhau.
vi.mock('../share/publicLinksApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../share/publicLinksApi')>()),
  createPublicLink: vi.fn(async () => ({ slug: 'ghi-chu-hop', cheDo: 'trang' as const })),
  revokePublicLink: vi.fn(async () => {}),
  listPublicLinks: vi.fn(async () => []),
  updatePublicLink: vi.fn(async () => {}),
  docLinkCongKhai: vi.fn(async () => ({
    slug: 'ghi-chu-hop', pageId: 'p1', title: 'T', icon: null,
    cheDo: 'trang', yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0, phamVi: 'cong_khai' as const,
  })),
  capNhatCauHinhLink: vi.fn(async () => {}),
}))
// Plugin đăng nhập giả cho ca chia sẻ đích danh; mặc định "không plugin" chứ không gọi hàm thật,
// vì hàm thật đọc VITE_NOTIONRAY_PLUGINS mà CI đặt sẵn (câu khi đó nêu tên plugin thật).
const dangNhapGia = vi.hoisted(() => ({ ten: null as string | null }))
vi.mock('../plugins/dangKy', async (importOriginal) => {
  const that = await importOriginal<typeof import('../plugins/dangKy')>()
  return { ...that, layTenDangNhap: () => dangNhapGia.ten ?? undefined }
})
vi.mock('./ChiaSeDichDanh', () => ({ default: (p: { slug: string }) => <div data-testid="chia-se-dich-danh-gia" data-slug={p.slug} /> }))
// Thân tab "Chia sẻ với tôi" có vòng nạp API riêng — mock ở đây; cũng KHÔNG
// mock chiaSeApi vì file này chỉ cần biết vỏ đổi tab đúng.
vi.mock('./PanelChiaSeVoiToiNoiDung', () => ({ default: () => <div data-testid="panel-chia-se-than-gia" /> }))
import {
  createPublicLink, revokePublicLink, PublicLinkError, docLinkCongKhai, capNhatCauHinhLink,
} from '../share/publicLinksApi'

const props = {
  pageId: 'p1',
  title: 'Ghi chú họp',
  slug: null as string | null,
  soTrangCon: 0,
  layout: 'note' as PageLayout,
  accent: null as string | null,
  laForm: false,
  onPublished: vi.fn(),
  onRevoked: vi.fn(),
  onError: vi.fn(),
  onSetLayout: vi.fn(),
  onDoiCheDo: vi.fn(),
  onDoiPhamVi: vi.fn(),
  onMoPhanHoi: vi.fn(),
  cauHinhCot: CAU_HINH_RONG,
  cauHinhCotBiKhoa: false,
  onGhiCauHinhCot: vi.fn(),
  onGhiDeCauHinhCot: vi.fn(),
  coTabVoiToi: false,
}

afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); dangNhapGia.ten = null })

// Nút ✕ trong panel bọc trong <Tip> — Tooltip.Root ngoài Tooltip.Provider ném
// lỗi ngay khi mount, mọi render() trong file này cần wrapper này (cùng
// pattern Main.test.tsx).
function Providers({ children }: { children: React.ReactNode }) {
  return <Tooltip.Provider delayDuration={0}>{children}</Tooltip.Provider>
}

type VoThuProps = Omit<PanelChiaSeProps, 'tab' | 'onDoiTab' | 'onClose'> & { tabDau?: TabChiaSe }

/**
 * Vỏ thử mô phỏng phần Main làm cho panel: nút `share-button` bật/tắt, panel
 * gọi `onClose` (✕/Esc/404) là gỡ NGAY (Main thật giữ thêm 200ms để trượt ra —
 * đã phủ ở Main.test), tab giữ ở cha. Mọi ca dưới đây kế thừa từ bản
 * SharePopover cũ (Radix Popover) nên vẫn "bấm nút rồi đọc bảng".
 */
function VoThu({ tabDau = 'trang', ...p }: VoThuProps) {
  const [mo, setMo] = useState(false)
  const [tab, setTab] = useState<TabChiaSe>(tabDau)
  return (
    <>
      <button type="button" data-testid="share-button" aria-expanded={mo} onClick={() => setMo((v) => !v)}>Share</button>
      {mo && <PanelChiaSe {...p} tab={tab} onDoiTab={setTab} onClose={() => setMo(false)} />}
    </>
  )
}

describe('PanelChiaSe — vỏ hai tab', () => {
  it('không có khoá API (coTabVoiToi=false) → không có tablist, thân là bảng chia sẻ trang', async () => {
    render(<VoThu {...props} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByRole('complementary', { name: 'Chia sẻ' })).toHaveClass('lich-su-panel')
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
  })
  it('có khoá API → hai tab "Trang này" / "Chia sẻ với tôi"; đổi tab đổi thân, ←/→ đổi tab và dời focus', async () => {
    render(<VoThu {...props} coTabVoiToi />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByRole('tablist', { name: 'Chia sẻ' })).toBeInTheDocument()
    expect(screen.getByTestId('chia-se-tab-trang')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('chia-se-tab-voi-toi'))
    expect(screen.getByTestId('chia-se-tab-voi-toi')).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByTestId('panel-chia-se-than-gia')).toBeInTheDocument()
    expect(screen.queryByTestId('share-panel')).toBeNull()
    await userEvent.keyboard('{ArrowLeft}')
    expect(screen.getByTestId('chia-se-tab-trang')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('chia-se-tab-trang')).toHaveFocus()
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
  })
  it('đang ở tab "với tôi" mà mất khoá API → về tab trang, không kẹt ở tab ẩn', async () => {
    const { rerender } = render(<VoThu {...props} coTabVoiToi tabDau="voi-toi" />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(await screen.findByTestId('panel-chia-se-than-gia')).toBeInTheDocument()
    rerender(<VoThu {...props} coTabVoiToi={false} tabDau="voi-toi" />)
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).toBeNull()
  })
  it('✕ và Esc đều đóng qua onClose (vỏ thử gỡ ngay)', async () => {
    render(<VoThu {...props} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    await userEvent.click(screen.getByRole('button', { name: 'Đóng bảng chia sẻ' }))
    expect(screen.queryByTestId('chia-se-panel')).toBeNull()
    await userEvent.click(screen.getByTestId('share-button'))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('chia-se-panel')).toBeNull()
  })
})

describe('PanelChiaSe — tab "Trang này" (trước là SharePopover)', () => {
  it('mặc định đóng; bấm nút mở ra bảng', async () => {
    render(<VoThu {...props} />, { wrapper: Providers })
    expect(screen.queryByTestId('share-panel')).toBeNull()
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
    expect(screen.getByTestId('share-button')).toHaveAttribute('aria-expanded', 'true')
  })

  it('công tắc có accessible name — không chỉ getByTestId mới thấy được', async () => {
    // role="switch" trơ trọi (ruột chỉ có span thumb aria-hidden) không có tên
    // cho screen reader nếu thiếu aria-labelledby. File này trước giờ chỉ
    // dùng getByTestId nên mù với lỗi đó — assertion getByRole ở đây khoá lại.
    render(<VoThu {...props} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByRole('switch', { name: 'Công khai trang này' })).toBeInTheDocument()
  })

  // Bật công khai một trang là mở luôn cả nhánh dưới nó (quyền suy từ cây ở
  // server). Bảng không nói ra thì người dùng chia sẻ nhiều hơn họ tưởng.
  it('nói rõ trang con cũng công khai khi trang có con', async () => {
    render(<VoThu {...props} soTrangCon={3} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByText(/3 trang con/)).toBeInTheDocument()
  })

  it('không nhắc trang con khi không có con', async () => {
    render(<VoThu {...props} soTrangCon={0} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByText('Ai có link đều đọc được trang này.')).toBeInTheDocument()
  })

  it('Esc đóng bảng', async () => {
    render(<VoThu {...props} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('share-panel')).toBeNull()
  })

  it('bật công tắc → gọi API và báo slug lên trên', async () => {
    render(<VoThu {...props} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    await userEvent.click(screen.getByTestId('share-toggle'))
    expect(createPublicLink).toHaveBeenCalledWith('p1', 'Ghi chú họp', undefined)
    expect(props.onPublished).toHaveBeenCalledWith('p1', 'ghi-chu-hop', 'trang')
  })

  it('đang công khai thì hiện URL đầy đủ và nút thu hồi', async () => {
    render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.getByTestId('share-url')).toHaveValue(`${location.origin}/p/ghi-chu-hop`)
    await userEvent.click(screen.getByTestId('share-revoke'))
    expect(revokePublicLink).toHaveBeenCalledWith('ghi-chu-hop')
    expect(props.onRevoked).toHaveBeenCalledWith('p1')
  })

  // Ô URL chỉ đọc + nút chép không cho xem ngay trang khách nhìn thấy; link này
  // là đường đi thẳng, và phải là <a> thật để còn chuột giữa / chuột phải.
  it('đang công khai thì có link "Mở liên kết" mở tab mới đúng URL', async () => {
    render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    const link = screen.getByTestId('share-open')
    expect(link).toHaveAttribute('href', `${location.origin}/p/ghi-chu-hop`)
    expect(link).toHaveAttribute('target', '_blank')
    // Thiếu rel thì tab mới giữ được `window.opener` trỏ về app.
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('chưa công khai thì không có link "Mở liên kết"', async () => {
    render(<VoThu {...props} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    expect(screen.queryByTestId('share-open')).toBeNull()
  })

  it('thu hồi gặp 404 → coi như ĐÃ thu hồi, không báo lỗi', async () => {
    // Link đã bị thu hồi ở tab/thiết bị khác: đích đến của thao tác đã đạt.
    // Báo lỗi rồi giữ công tắc ở thế "đang công khai" khiến người dùng bấm lại
    // mãi một link không còn tồn tại.
    vi.mocked(revokePublicLink).mockRejectedValueOnce(new PublicLinkError('không còn', 404))
    render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    await userEvent.click(screen.getByTestId('share-revoke'))
    expect(props.onRevoked).toHaveBeenCalledWith('p1')
    expect(props.onError).not.toHaveBeenCalled()
  })

  it('thu hồi lỗi mạng (KHÔNG phải 404) → vẫn báo lỗi, không giả vờ thành công', async () => {
    vi.mocked(revokePublicLink).mockRejectedValueOnce(new PublicLinkError('mất mạng', null))
    render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    await userEvent.click(screen.getByTestId('share-revoke'))
    expect(props.onError).toHaveBeenCalledWith('mất mạng')
    expect(props.onRevoked).not.toHaveBeenCalled()
  })

  it('API lỗi → gọi onError, KHÔNG nuốt lỗi', async () => {
    vi.mocked(createPublicLink).mockRejectedValueOnce(new Error('Khoá API không còn hợp lệ.'))
    render(<VoThu {...props} />, { wrapper: Providers })
    await userEvent.click(screen.getByTestId('share-button'))
    await userEvent.click(screen.getByTestId('share-toggle'))
    expect(props.onError).toHaveBeenCalledWith('Khoá API không còn hợp lệ.')
  })

  it('nút sao chép morph sang "✓ Đã chép" rồi tự trả về sau 1,5s', async () => {
    // Fake timer CHỈ trong ca này: hành vi cần khoá là "tự trả về sau 1,5s";
    // chờ thật thì test chậm, chờ ngắn hơn thì xanh cả khi timeout sai.
    // Và KHÔNG dùng userEvent dưới fake timer — trong dự án Vitest này nó treo
    // vĩnh viễn (xem ghi chú đầu ToastHost.test.tsx). fireEvent + act cho đúng
    // kết quả mà không phụ thuộc chi tiết nội bộ của RTL.
    vi.useFakeTimers()
    // jsdom không có Clipboard API — không cấp bản giả thì chep() ném và nhánh
    // thành công không bao giờ chạy.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => {}) },
    })
    try {
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await act(async () => {
        fireEvent.click(screen.getByTestId('share-button'))
      })
      const nut = screen.getByTestId('share-copy')
      expect(nut.textContent).toContain('Sao chép')

      await act(async () => {
        fireEvent.click(nut)
      })
      expect(nut.textContent).toContain('✓')
      expect(nut.textContent).toContain('Đã chép')

      await act(async () => {
        vi.advanceTimersByTime(1500)
      })
      expect(nut.textContent).toBe('Sao chép')
    } finally {
      vi.useRealTimers()
    }
  })

  it('bấm chép lần 2 khi ✓ đang hiện thì GIA HẠN 1,5s tính từ lần bấm sau', async () => {
    vi.useFakeTimers()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => {}) },
    })
    try {
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await act(async () => {
        fireEvent.click(screen.getByTestId('share-button'))
      })
      const nut = screen.getByTestId('share-copy')
      await act(async () => {
        fireEvent.click(nut)
      })
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
      await act(async () => {
        fireEvent.click(nut) // lần 2 lúc ✓ còn 500ms
      })
      await act(async () => {
        vi.advanceTimersByTime(1000) // timer cũ (nếu không gia hạn) đã nổ ở mốc 500
      })
      expect(nut.textContent, 'nhãn ✓ phải được gia hạn theo lần bấm sau').toContain('Đã chép')
      await act(async () => {
        vi.advanceTimersByTime(500)
      })
      expect(nut.textContent).toBe('Sao chép')
    } finally {
      vi.useRealTimers()
    }
  })

  describe('kiểu trình bày', () => {
    it('trang chưa chia sẻ → không có khối kiểu trình bày', async () => {
      // Chưa có link thì kiểu trình bày chưa có nghĩa gì; hiện ra chỉ làm bảng rối.
      render(<VoThu {...props} slug={null} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.queryByTestId('share-layout')).toBeNull()
    })

    it('trang đã chia sẻ → chọn Tài liệu gọi onSetLayout với màu mặc định', async () => {
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await userEvent.click(screen.getByTestId('share-layout-doc'))
      expect(props.onSetLayout).toHaveBeenCalledWith('p1', 'doc', '#002471')
    })

    it('đang ở Tài liệu → chọn Ghi chú GIỮ màu đã chọn', async () => {
      // So sánh hai kiểu là thao tác tự nhiên nhất khi thử tính năng: bật Tài
      // liệu, chọn màu, xem thử, bấm Ghi chú, rồi bấm Tài liệu lại. Xoá màu ở
      // bước áp chót làm bước cuối rơi về navy — người dùng mất lựa chọn họ đã
      // bỏ công đặt, không một dòng nào báo. `accent` mồ côi vô hại ở mọi tầng
      // dưới: `PublicPage` chỉ đặt `--doc-accent` khi layout là 'doc'.
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" accent="#112233" />, {
        wrapper: Providers,
      })
      await userEvent.click(screen.getByTestId('share-button'))
      await userEvent.click(screen.getByTestId('share-layout-note'))
      expect(props.onSetLayout).toHaveBeenCalledWith('p1', 'note', '#112233')
    })

    it('đóng bảng rồi mở lại → ô hex về màu đang lưu, bản nháp bỏ dở không ghi', async () => {
      // Radix unmount Popover.Content khi đóng, mà gỡ phần tử đang focus KHÔNG
      // phát `blur`. Nên `hex`/`daGo` sống sót qua lần đóng: mở lại thì ô hiện
      // màu người dùng đã HUỶ, và lượt blur đầu tiên (chỉ bấm vào rồi bấm ra)
      // ghi luôn màu đó — thủng đúng bản vá "không gõ gì thì không ghi".
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" accent="#067647" />, {
        wrapper: Providers,
      })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('share-accent-hex')
      await userEvent.clear(o)
      await userEvent.type(o, '#ff0000')
      await userEvent.keyboard('{Escape}')
      expect(props.onSetLayout, 'huỷ bằng Escape thì không được ghi gì').not.toHaveBeenCalled()

      await userEvent.click(screen.getByTestId('share-button'))
      const lai = screen.getByTestId('share-accent-hex')
      expect(lai).toHaveValue('#067647')
      fireEvent.blur(lai)
      expect(props.onSetLayout, 'chỉ rời ô mà không gõ gì thì không ghi').not.toHaveBeenCalled()
    })

    it('bảng màu chỉ hiện khi đang ở Tài liệu', async () => {
      const { rerender } = render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.queryByTestId('share-accent-navy')).toBeNull()
      rerender(<VoThu {...props} slug="ghi-chu-hop" layout="doc" />)
      expect(screen.getByTestId('share-accent-navy')).toBeInTheDocument()
    })

    it('không có preset tím — quy tắc palette của dự án', async () => {
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      // Regex khớp cả ô nhập hex (share-accent-hex) và dòng ghi chú
      // (share-accent-note) — hai phần tử đó không có data-mau nên phải lọc ra
      // trước khi so khớp danh sách preset, nếu không mảng lệch phần tử `null`.
      const mau = screen
        .getAllByTestId(/^share-accent-/)
        .filter((el) => el.hasAttribute('data-mau'))
        .map((el) => el.getAttribute('data-mau'))
      expect(mau).not.toContain('#6941c6')
      expect(mau).toEqual(['#002471', '#067647', '#b42318', '#344054', '#8a6d00'])
    })

    it('hex tự nhập quá sáng bị làm sẫm VÀ nói cho người dùng biết', async () => {
      // Âm thầm đổi màu người ta vừa gõ là hành vi tệ nhất trong ba lựa chọn
      // (nhận nguyên / từ chối / sửa im lặng).
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('share-accent-hex')
      await userEvent.clear(o)
      await userEvent.type(o, '#ffee00')
      fireEvent.blur(o)
      // Giá trị TẤT ĐỊNH, không phải `expect.not.stringMatching(/#ffee00/)`:
      // bản cũ vẫn xanh kể cả khi `chuanHoaAccent` trả về một màu sai bét, miễn
      // không phải màu vừa gõ. `#ffee00` tương phản 1,14:1 với nền trắng; nhân
      // 0,92 mỗi vòng thì tới vòng thứ 8 ra `#7f7700` và đạt ngưỡng 4,5:1.
      expect(props.onSetLayout).toHaveBeenCalledWith('p1', 'doc', '#7f7700')
      expect(screen.getByTestId('share-accent-note')).toBeInTheDocument()
    })

    it('hex sai dạng → báo lỗi, không gọi onSetLayout', async () => {
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('share-accent-hex')
      await userEvent.clear(o)
      await userEvent.type(o, 'xanh')
      fireEvent.blur(o)
      expect(props.onSetLayout).not.toHaveBeenCalled()
      expect(props.onError).toHaveBeenCalledWith('Mã màu phải có dạng #rrggbb, ví dụ #002471.')
    })

    // Vỏ PanelChiaSe key thân tab theo `pageId` — bỏ key đi thì ô hex (đọc
    // `accent` một lần lúc mount) giữ màu của TRANG CŨ sau khi đổi trang.
    it('đổi trang → ô hex đồng bộ lại theo màu của trang mới', async () => {
      const { rerender } = render(
        <VoThu {...props} pageId="p1" slug="ghi-chu-hop" layout="doc" accent="#112233" />,
        { wrapper: Providers },
      )
      await userEvent.click(screen.getByTestId('share-button'))
      // Panel KHÔNG đóng khi đổi trang (khác popover cũ) — thân tab key theo
      // pageId nên mount lại với màu của trang mới, không cần mở lại.
      rerender(<VoThu {...props} pageId="p2" slug="ghi-chu-hop" layout="doc" accent="#067647" />)
      expect(screen.getByTestId('chia-se-panel')).toBeInTheDocument()
      expect(screen.getByTestId('share-accent-hex')).toHaveValue('#067647')
    })

    // onBlur chạy vô điều kiện — nếu không so sánh với màu đang lưu, chỉ
    // focus vào ô rồi rời đi (không sửa gì) cũng ghi đè một lượt onSetLayout.
    it('rời ô hex mà không sửa gì → không ghi thêm lượt onSetLayout', async () => {
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" accent="#112233" />, {
        wrapper: Providers,
      })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('share-accent-hex')
      await userEvent.click(o)
      fireEvent.blur(o)
      expect(props.onSetLayout).not.toHaveBeenCalled()
    })

    // Cùng bảng, cùng trang, nhưng màu đã đổi từ MÁY KHÁC qua CRDT trong lúc
    // bảng đang mở. Ô hex cố ý không đồng bộ lại (deps chỉ có `pageId`, để
    // không nuốt dòng báo "đã làm sẫm màu"), nên nó giữ màu CŨ. Nếu lượt ghi
    // chỉ dựa vào phép so "hex đã chuẩn hoá ≠ accent mới nhất" thì chỉ bấm vào
    // ô rồi bấm ra ngoài cũng QUAY NGƯỢC màu về giá trị cũ.
    it('accent đổi từ máy khác rồi rời ô hex không gõ gì → KHÔNG quay ngược màu', async () => {
      const { rerender } = render(
        <VoThu {...props} pageId="p1" slug="ghi-chu-hop" layout="doc" accent="#067647" />,
        { wrapper: Providers },
      )
      await userEvent.click(screen.getByTestId('share-button'))
      // Cùng pageId, chỉ accent đổi — đúng hình dạng của một lượt merge CRDT.
      rerender(<VoThu {...props} pageId="p1" slug="ghi-chu-hop" layout="doc" accent="#b42318" />)
      const o = screen.getByTestId('share-accent-hex')
      expect(o).toHaveValue('#067647')
      await userEvent.click(o)
      fireEvent.blur(o)
      expect(props.onSetLayout).not.toHaveBeenCalled()
    })

    it('gõ mã màu sai rồi rời ô hai lần → chỉ báo lỗi MỘT lần', async () => {
      // Nhánh `kq === null` return sớm mà không dọn `daGo`, nên MỌI lượt blur
      // sau đó — kể cả chỉ bấm vào ô rồi bấm ra — lại bắn đúng toast này. Người
      // dùng bị mắng đi mắng lại vì một lỗi họ đã bỏ qua từ lâu.
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" accent="#067647" />, {
        wrapper: Providers,
      })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('share-accent-hex')
      await userEvent.clear(o)
      await userEvent.type(o, 'khong-phai-mau')
      fireEvent.blur(o)
      expect(props.onError).toHaveBeenCalledTimes(1)

      // Ô cũng phải quay về màu ĐANG LƯU: giữ chuỗi rác trong ô là hiển thị một
      // giá trị không hề được áp ở đâu.
      expect(o).toHaveValue('#067647')

      await userEvent.click(o)
      fireEvent.blur(o)
      expect(props.onError, 'lượt blur thứ hai không được bắn lại toast').toHaveBeenCalledTimes(1)
    })

    it('gõ dở rồi bấm swatch → áp đúng màu swatch, không báo lỗi, đúng MỘT lượt ghi', async () => {
      // `mousedown` của swatch phát TRƯỚC khi ô hex mất focus, nhưng React gọi
      // `onBlur` trước `onClick`. Không huỷ bản nháp ở `mousedown` thì lượt blur
      // đó hoặc bắn toast oan (nháp không hợp lệ) hoặc sinh HAI lượt ghi CRDT
      // liên tiếp — lượt sau đè lượt trước, người dùng thấy màu nhấp nháy.
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" accent="#002471" />, {
        wrapper: Providers,
      })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('share-accent-hex')
      await userEvent.clear(o)
      await userEvent.type(o, '#0676')
      await userEvent.click(screen.getByTestId('share-accent-xanh-la'))

      expect(props.onError).not.toHaveBeenCalled()
      expect(props.onSetLayout).toHaveBeenCalledTimes(1)
      expect(props.onSetLayout).toHaveBeenLastCalledWith('p1', 'doc', '#067647')
    })

    // Hai ca dưới dùng `#b42318` (Đỏ đồng) chứ không phải preset nào khác, và đó
    // là điều kiện SỐNG CÒN của chúng: bốn preset kia — #002471, #067647,
    // #344054 — toàn chữ số, nên `.toUpperCase()` trên chúng là no-op và ca test
    // sẽ xanh kể cả khi code vẫn so sánh phân biệt hoa/thường. `#b42318` có chữ
    // `b`, `#8a6d00` có `a`/`d`; chỉ hai màu đó đo được thứ cần đo.
    const DO_DONG_HOA = '#B42318'

    it('accent lưu bằng chữ HOA vẫn nhận ra đúng swatch đang chọn', async () => {
      // `laMauHopLe` dùng cờ `i`, nên '#b42318' viết HOA vẫn hợp lệ và vẫn tới
      // được PageMeta — qua ô hex người dùng tự gõ, qua CRDT của máy khác, hoặc
      // qua một file backup nhập vào. So sánh phân biệt hoa/thường làm swatch
      // mất trạng thái đã-chọn.
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" accent={DO_DONG_HOA} />, {
        wrapper: Providers,
      })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.getByTestId('share-accent-do-dong')).toHaveAttribute('aria-pressed', 'true')
    })

    it('accent chữ HOA: gõ lại đúng màu đó không sinh lượt ghi thừa', async () => {
      // Cùng gốc với ca trên, nhánh khác: `ápHexTuNhap` so `kq.mau` (LUÔN chữ
      // thường, vì `chuanHoaAccent` hạ chữ đầu vào) với `accent` thô. Không hạ
      // chữ thường thì mọi lượt blur đều thấy "khác" và ghi thêm một lượt CRDT
      // không đổi gì.
      render(<VoThu {...props} slug="ghi-chu-hop" layout="doc" accent={DO_DONG_HOA} />, {
        wrapper: Providers,
      })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('share-accent-hex')
      await userEvent.clear(o)
      await userEvent.type(o, '#b42318')
      fireEvent.blur(o)

      expect(props.onSetLayout).not.toHaveBeenCalled()
    })
  })

  describe('luật tô màu ô trong bảng', () => {
    const luat: LuatMau = {
      cot: 'Hạn',
      phep: 'truocHomNay',
      giaTri: '',
      giaTri2: '',
      mau: '#d92d20',
      to: 'nen',
    }
    const mot: CauHinhCot = { luat: [luat], luaChon: [] }

    // Tô màu ô áp NGAY LÚC SOẠN, không đợi công khai — nên panel phải nằm
    // NGOÀI khối `{slug !== null && …}`. Đặt trong đó làm
    // panel biến mất với mọi trang chưa từng chia sẻ, tức đúng phần lớn trang.
    it('hiện panel khai luật kể cả khi trang CHƯA công khai', async () => {
      render(<VoThu {...props} slug={null} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.getByTestId('cot-panel')).toBeInTheDocument()
    })

    it('hiện đúng số luật đang có', async () => {
      render(<VoThu {...props} cauHinhCot={mot} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(1)
    })

    it('bấm "Thêm luật" báo lên kèm pageId của trang đang mở', async () => {
      render(<VoThu {...props} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await userEvent.click(screen.getByTestId('cot-them-luat'))
      expect(props.onGhiCauHinhCot).toHaveBeenCalledTimes(1)
      const [pageId, c] = vi.mocked(props.onGhiCauHinhCot).mock.calls[0] as [string, CauHinhCot]
      expect(pageId).toBe('p1')
      expect(c.luat).toHaveLength(1)
    })

    // `onGhiDe` là đường thoát khỏi trạng thái khoá. Nó đi qua ĐÚNG
    // chuỗi prop như `onGhi` nhưng là một callback khác — quên nối ở tầng này
    // thì panel vẫn vẽ nút, bấm vào không có gì xảy ra, và không ca nào của
    // panel hay của App bắt được vì cả hai đầu đều tự mock lấy.
    it('xác nhận ghi đè báo lên kèm pageId, KHÔNG đi nhầm sang onGhiCauHinhCot', async () => {
      render(<VoThu {...props} cauHinhCot={mot} cauHinhCotBiKhoa />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await userEvent.click(screen.getByTestId('cot-ghi-de'))
      await userEvent.click(screen.getByTestId('cot-ghi-de-xac-nhan'))
      expect(props.onGhiDeCauHinhCot).toHaveBeenCalledTimes(1)
      expect(props.onGhiCauHinhCot).not.toHaveBeenCalled()
      const [pageId, c] = vi.mocked(props.onGhiDeCauHinhCot).mock.calls[0] as [string, CauHinhCot]
      expect(pageId).toBe('p1')
      expect(c).toEqual(mot)
    })

    it('mã màu sai dạng đi ra đúng kênh báo lỗi sẵn có của bảng', async () => {
      render(<VoThu {...props} cauHinhCot={mot} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      const o = screen.getByTestId('cot-mau-hex')
      await userEvent.clear(o)
      await userEvent.type(o, 'đỏ tươi')
      fireEvent.blur(o)
      expect(props.onError).toHaveBeenCalledWith('Mã màu phải có dạng #rrggbb, ví dụ #d92d20.')
    })

    // App KHÔNG cầm `editor` dưới bất kỳ dạng nào, nên tên cột chỉ tới được
    // panel qua cầu nối cấp module mà `cotDecorations` ghi mỗi lượt vẽ. Quên
    // nối thì cảnh báo "trỏ hụt" im lặng không bao giờ hiện.
    it('lấy tên cột từ cầu nối cotContext để cảnh báo luật trỏ hụt', async () => {
      setTenCotHienTai(['Hạng mục'])
      try {
        render(<VoThu {...props} cauHinhCot={mot} />, { wrapper: Providers })
        await userEvent.click(screen.getByTestId('share-button'))
        expect(screen.getByTestId('cot-khong-khop')).toBeInTheDocument()
      } finally {
        setTenCotHienTai(null)
      }
    })

    it('chưa biết trang có cột nào → không cảnh báo gì', async () => {
      setTenCotHienTai(null)
      render(<VoThu {...props} cauHinhCot={mot} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      // Khẳng định luật ĐANG HIỆN trước: `queryByTestId(...).not` một mình vẫn
      // xanh cả khi panel biến mất hẳn — đúng lỗi mà ca này chặn.
      expect(screen.getAllByTestId('cot-luat-dong')).toHaveLength(1)
      expect(screen.queryByTestId('cot-khong-khop')).not.toBeInTheDocument()
    })
  })

  describe('chế độ form', () => {
    const cauHinh = (over: Partial<Awaited<ReturnType<typeof docLinkCongKhai>>> = {}) =>
      vi.mocked(docLinkCongKhai).mockResolvedValue({
        slug: 'ghi-chu-hop', pageId: 'p1', title: 'T', icon: null,
        cheDo: 'trang', yeuCauDanhTinh: false, dongNhan: false, soPhanHoi: 0, phamVi: 'cong_khai', ...over,
      })

    it('chưa công khai → không có công tắc "Dùng trang này làm form"', async () => {
      render(<VoThu {...props} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.queryByTestId('share-che-do-form')).toBeNull()
    })

    it('đang công khai → nạp cấu hình khi mở; công tắc form TẮT; bật → PATCH cheDo form + onDoiCheDo; tắt lại → PATCH cheDo trang', async () => {
      cauHinh()
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await waitFor(() => expect(docLinkCongKhai).toHaveBeenCalledWith('ghi-chu-hop'))
      const congTac = await screen.findByTestId('share-che-do-form')
      expect(congTac).toHaveAttribute('role', 'switch')
      expect(congTac).toHaveAttribute('aria-checked', 'false')
      expect(congTac).toHaveAccessibleName('Dùng trang này làm form')
      await userEvent.click(congTac)
      expect(capNhatCauHinhLink).toHaveBeenCalledWith('ghi-chu-hop', { cheDo: 'form' })
      expect(props.onDoiCheDo).toHaveBeenCalledWith('p1', 'form')
      expect(screen.getByTestId('share-che-do-form')).toHaveAttribute('aria-checked', 'true')
      await userEvent.click(screen.getByTestId('share-che-do-form'))
      expect(capNhatCauHinhLink).toHaveBeenLastCalledWith('ghi-chu-hop', { cheDo: 'trang' })
      expect(props.onDoiCheDo).toHaveBeenLastCalledWith('p1', 'trang')
    })

    // Yêu cầu của chủ dự án: tab "Trang này" trộn chia sẻ với cấu hình form
    // thành một cột dài không tiêu đề. Chia BỐN khu có tiêu đề: Liên kết ·
    // Ai được xem · Trình bày · Form — chỉ sắp xếp lại, không đổi state/API.
    it('bố cục: đã công khai → bốn khu có tiêu đề đúng thứ tự; khu Form thu gọn còn công tắc khi tắt', async () => {
      cauHinh()
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await screen.findByTestId('share-che-do-form')
      const tieuDe = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
      expect(tieuDe).toEqual(['Liên kết', 'Ai được xem', 'Trình bày', 'Form'])
      // Khu Liên kết chứa công tắc công khai + URL; khu Ai được xem chứa Phạm vi.
      expect(within(screen.getByTestId('share-khu-lien-ket')).getByTestId('share-toggle')).toBeInTheDocument()
      expect(within(screen.getByTestId('share-khu-lien-ket')).getByTestId('share-url')).toBeInTheDocument()
      expect(within(screen.getByTestId('share-khu-ai-xem')).getByRole('radiogroup', { name: 'Phạm vi' })).toBeInTheDocument()
      expect(within(screen.getByTestId('share-khu-trinh-bay')).getByTestId('share-layout')).toBeInTheDocument()
      // Tắt form → khu Form chỉ còn công tắc, không có tuỳ chọn con.
      const khuForm = screen.getByTestId('share-khu-form')
      expect(within(khuForm).getByTestId('share-che-do-form')).toBeInTheDocument()
      expect(within(khuForm).queryByTestId('share-yeu-cau-danh-tinh')).toBeNull()
      expect(within(khuForm).queryByTestId('share-dong-nhan')).toBeNull()
      expect(within(khuForm).queryByTestId('share-xem-phan-hoi')).toBeNull()
    })

    // A form page still renders with the chosen layout on /p/ (PublicPage sets
    // data-layout/--doc-accent for every page; publicPage.css has form × doc
    // rules), so the layout section must stay reachable while form mode is on —
    // otherwise a layout picked earlier is applied but impossible to change.
    it('bố cục: chế độ form → tuỳ chọn con nằm TRONG khu Form, khu Trình bày VẪN hiện và đổi được', async () => {
      cauHinh({ cheDo: 'form', soPhanHoi: 3 })
      render(<VoThu {...props} slug="ghi-chu-hop" laForm />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      const khuForm = await screen.findByTestId('share-khu-form')
      expect(within(khuForm).getByTestId('share-yeu-cau-danh-tinh')).toBeInTheDocument()
      expect(within(khuForm).getByTestId('share-dong-nhan')).toBeInTheDocument()
      expect(within(khuForm).getByTestId('share-xem-phan-hoi')).toBeInTheDocument()
      const tieuDe = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
      expect(tieuDe).toEqual(['Liên kết', 'Ai được xem', 'Trình bày', 'Form'])
      const khuTrinhBay = screen.getByTestId('share-khu-trinh-bay')
      await userEvent.click(within(khuTrinhBay).getByTestId('share-layout-doc'))
      expect(props.onSetLayout).toHaveBeenCalledWith('p1', 'doc', '#002471')
    })

    it('bố cục: chưa công khai → chỉ khu Liên kết, không có Ai được xem / Trình bày / Form', async () => {
      render(<VoThu {...props} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(screen.getByTestId('share-khu-lien-ket')).toBeInTheDocument()
      expect(screen.queryByTestId('share-khu-ai-xem')).toBeNull()
      expect(screen.queryByTestId('share-khu-trinh-bay')).toBeNull()
      expect(screen.queryByTestId('share-khu-form')).toBeNull()
    })

    it('chế độ form: mô tả đổi, hai công tắc PATCH đúng trường, dòng phản hồi mở panel', async () => {
      cauHinh({ cheDo: 'form', soPhanHoi: 3 })
      render(<VoThu {...props} slug="ghi-chu-hop" laForm soTrangCon={2} />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(await screen.findByText(/điền được form này/)).toBeInTheDocument()
      expect(screen.queryByText(/2 trang con/)).toBeNull()
      await userEvent.click(screen.getByTestId('share-yeu-cau-danh-tinh'))
      expect(capNhatCauHinhLink).toHaveBeenLastCalledWith('ghi-chu-hop', { yeuCauDanhTinh: true })
      expect(screen.getByTestId('share-yeu-cau-danh-tinh')).toHaveAttribute('aria-checked', 'true')
      await userEvent.click(screen.getByTestId('share-dong-nhan'))
      expect(capNhatCauHinhLink).toHaveBeenLastCalledWith('ghi-chu-hop', { dongNhan: true })
      expect(screen.getByTestId('share-xem-phan-hoi')).toHaveTextContent('3 phản hồi')
      await userEvent.click(screen.getByTestId('share-xem-phan-hoi'))
      expect(props.onMoPhanHoi).toHaveBeenCalled()
    })

    it('PATCH hỏng → onError, công tắc quay về giá trị cũ', async () => {
      cauHinh({ cheDo: 'form' })
      vi.mocked(capNhatCauHinhLink).mockRejectedValueOnce(new PublicLinkError('Mất mạng', null))
      render(<VoThu {...props} slug="ghi-chu-hop" laForm />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await userEvent.click(await screen.findByTestId('share-dong-nhan'))
      await waitFor(() => expect(props.onError).toHaveBeenCalledWith('Mất mạng'))
      expect(screen.getByTestId('share-dong-nhan')).toHaveAttribute('aria-checked', 'false')
    })

    // Bấm switch A (PATCH A đang bay) rồi bấm switch B (PATCH B xong ngay) —
    // PATCH A hỏng sau đó không được ghi đè MẤT thay đổi B (server B đã đúng).
    // Rollback bằng "snapshot toàn state trước A" làm mất
    // đúng lượt B này; rollback phải CHỈ đụng trường của patch đang lỗi.
    it('PATCH A hỏng trong lúc B đã xong → rollback CHỈ trường A, giữ nguyên B', async () => {
      cauHinh({ cheDo: 'form' })
      let tuChoiA: (error: unknown) => void = () => {}
      vi.mocked(capNhatCauHinhLink)
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { tuChoiA = reject }))
        .mockImplementationOnce(async () => {})
      render(<VoThu {...props} slug="ghi-chu-hop" laForm />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      // A: yêu cầu danh tính — PATCH treo (chưa resolve/reject).
      await userEvent.click(await screen.findByTestId('share-yeu-cau-danh-tinh'))
      // B: đóng nhận — PATCH thứ hai, resolve ngay.
      await userEvent.click(screen.getByTestId('share-dong-nhan'))
      await waitFor(() => expect(screen.getByTestId('share-dong-nhan')).toHaveAttribute('aria-checked', 'true'))

      await act(async () => {
        tuChoiA(new PublicLinkError('Mất mạng', null))
      })
      await waitFor(() => expect(props.onError).toHaveBeenCalledWith('Mất mạng'))
      expect(screen.getByTestId('share-yeu-cau-danh-tinh')).toHaveAttribute('aria-checked', 'false')
      expect(screen.getByTestId('share-dong-nhan'), 'B đã PATCH xong, không được bị A rollback đè mất').toHaveAttribute('aria-checked', 'true')
    })

    it('nạp cấu hình hỏng → vẫn hiện URL/thu hồi, ghi "Không tải được cấu hình"', async () => {
      vi.mocked(docLinkCongKhai).mockRejectedValueOnce(new PublicLinkError('lỗi', 500))
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      expect(await screen.findByText('Không tải được cấu hình chia sẻ.')).toBeInTheDocument()
      expect(screen.getByTestId('share-url')).toBeInTheDocument()
      expect(props.onError).not.toHaveBeenCalled()
    })

    // 404 lúc nạp/PATCH = link đã thu hồi ở tab khác — đóng bảng và
    // để App gỡ trạng thái công khai, không hiện "Không tải được cấu hình".
    it('nạp cấu hình 404 → onRevoked, đóng bảng, không onError', async () => {
      vi.mocked(docLinkCongKhai).mockRejectedValueOnce(new PublicLinkError('không còn', 404))
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await waitFor(() => expect(props.onRevoked).toHaveBeenCalledWith('p1'))
      expect(props.onError).not.toHaveBeenCalled()
      expect(screen.queryByTestId('share-url')).toBeNull()
    })
    it('PATCH công tắc 404 → onRevoked, đóng bảng, không rollback/onError', async () => {
      cauHinh({ cheDo: 'form' })
      vi.mocked(capNhatCauHinhLink).mockRejectedValueOnce(new PublicLinkError('không còn', 404))
      render(<VoThu {...props} slug="ghi-chu-hop" laForm />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await userEvent.click(await screen.findByTestId('share-dong-nhan'))
      await waitFor(() => expect(props.onRevoked).toHaveBeenCalledWith('p1'))
      expect(props.onError).not.toHaveBeenCalled()
    })

    it('radio Phạm vi — chọn "Chỉ người được mời" → PATCH phamVi, mở khối mời (lazy) và dòng nhắc; lỗi → rollback về "Ai có link"', async () => {
      // Precondition tường minh — `clearAllMocks` KHÔNG xoá `mockResolvedValue`
      // đã đặt ở ca trước (chỉ reset calls/results), nên không gọi `cauHinh()`
      // ở đây làm ca này âm thầm ăn theo mock sót của ca liền trước.
      cauHinh()
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      const dichDanh = await screen.findByTestId('share-pham-vi-dich-danh')
      expect(screen.getByTestId('share-pham-vi-cong-khai')).toHaveAttribute('aria-checked', 'true')
      expect(screen.queryByTestId('chia-se-dich-danh-gia')).toBeNull()
      // App giữ tập link riêng (badge, cắt nhánh, dialog kéo):
      // báo lúc NẠP (phạm vi có thể đã đổi ở tab khác) và sau PATCH thành công.
      expect(props.onDoiPhamVi).toHaveBeenCalledWith('p1', 'cong_khai')
      await userEvent.click(dichDanh)
      expect(capNhatCauHinhLink).toHaveBeenCalledWith('ghi-chu-hop', { phamVi: 'dich_danh' })
      await waitFor(() => expect(props.onDoiPhamVi).toHaveBeenCalledWith('p1', 'dich_danh'))
      expect(await screen.findByTestId('chia-se-dich-danh-gia')).toHaveAttribute('data-slug', 'ghi-chu-hop')
      // Không có plugin đăng nhập → câu không nêu tên dịch vụ nào.
      expect(screen.getByTestId('share-note-dich-danh')).toHaveTextContent(/^Người nhận phải đăng nhập bằng đúng email đã mời\.$/)
      vi.mocked(capNhatCauHinhLink).mockRejectedValueOnce(new Error('hỏng'))
      vi.mocked(props.onDoiPhamVi).mockClear()
      await userEvent.click(screen.getByTestId('share-pham-vi-cong-khai'))
      await waitFor(() => expect(props.onError).toHaveBeenCalledWith('hỏng'))
      expect(screen.getByTestId('share-pham-vi-dich-danh')).toHaveAttribute('aria-checked', 'true')
      // PATCH hỏng → KHÔNG báo App đổi phạm vi (App vẫn coi là riêng, đúng server).
      expect(props.onDoiPhamVi).not.toHaveBeenCalled()
    })

    it('có plugin đăng nhập → dòng nhắc nêu đúng tên dịch vụ của plugin', async () => {
      dangNhapGia.ten = 'id.example.com'
      cauHinh()
      render(<VoThu {...props} slug="ghi-chu-hop" />, { wrapper: Providers })
      await userEvent.click(screen.getByTestId('share-button'))
      await userEvent.click(await screen.findByTestId('share-pham-vi-dich-danh'))
      expect(await screen.findByTestId('chia-se-dich-danh-gia')).toBeInTheDocument()
      expect(screen.getByTestId('share-note-dich-danh')).toHaveTextContent('Người nhận phải đăng nhập id.example.com bằng đúng email đã mời.')
    })
  })
})
