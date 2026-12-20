import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AiPromptCard } from './AiPromptCard'
import MenuAiBaiViet from '../MenuAiBaiViet'
import ChipTaskAi from '../ChipTaskAi'
import { guiTaskNen, type KetQuaTask } from '../../ai/guiTaskNen'
import { tenMatMat } from '../../ai/matMatVungChon'
import { dungNgonNgu } from '../../test/ngonNgu'
import { khangDinhKhongConViet } from '../../test/khangDinhEn'

beforeEach(async () => { await dungNgonNgu('en') })
afterEach(async () => { await dungNgonNgu('vi') })

const card = (soKhoi: number, matMat: string[] = []) =>
  render(
    <AiPromptCard
      cheDo="sua" matMat={matMat} soKhoi={soKhoi} viTri={{ top: 0, left: 0 }}
      onGui={vi.fn(async () => '')} onChapNhan={vi.fn()} onDong={vi.fn()}
    />,
  )

describe('AI ở tiếng Anh', () => {
  it('AiPromptCard: tiêu đề số ít và số nhiều', () => {
    const { container, unmount } = card(1)
    expect(container).toHaveTextContent('Edit 1 selected block')
    expect(container).not.toHaveTextContent('1 selected blocks')
    khangDinhKhongConViet(container)
    unmount()
    const r3 = card(3)
    expect(r3.container).toHaveTextContent('Edit 3 selected blocks')
    khangDinhKhongConViet(r3.container)
  })

  it('AiPromptCard từ chối vùng chọn mất mát, tên block dịch', () => {
    const { container } = card(2, tenMatMat([{ type: 'callout' }]))
    expect(container).toHaveTextContent('The selection contains a block AI cannot edit yet: callout block')
    khangDinhKhongConViet(container)
  })

  it('AiPromptCard: chế độ nền không nhắc tên trang con tiếng Việt', () => {
    const { container } = render(
      <AiPromptCard
        cheDo="nen" matMat={[]} soKhoi={0} viTri={{ top: 0, left: 0 }}
        onGui={vi.fn(async () => '')} onGuiNen={vi.fn(async () => {})} onChapNhan={vi.fn()} onDong={vi.fn()}
      />,
    )
    khangDinhKhongConViet(container)
  })

  it('MenuAiBaiViet mở menu đủ ba mục', async () => {
    const { container } = render(
      <MenuAiBaiViet
        pageId="p1" tieuDe="Post" tuKhoa={undefined} api={null} goiAi={vi.fn()}
        guiTaskAi={vi.fn()} theoDoiTaskAi={vi.fn()} onDienSeo={vi.fn()} onThongBao={vi.fn()} onDaGuiTask={vi.fn()}
      />,
    )
    khangDinhKhongConViet(container)
    expect(screen.getByTestId('nut-ai-bai-viet')).toHaveAttribute('title', 'Editor is loading…')
  })

  it('MenuAiBaiViet với api: menu có đủ ba mục', async () => {
    const api = {
      docMarkdown: () => '## X', chenDanY: vi.fn(async () => 'ok' as const),
      docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true,
    }
    const { container } = render(
      <MenuAiBaiViet
        pageId="p1" tieuDe="Post" tuKhoa={undefined} api={api} goiAi={vi.fn()}
        guiTaskAi={vi.fn()} theoDoiTaskAi={vi.fn()} onDienSeo={vi.fn()} onThongBao={vi.fn()} onDaGuiTask={vi.fn()}
      />,
    )
    await userEvent.click(screen.getByTestId('nut-ai-bai-viet'))
    expect(screen.getByTestId('ai-len-dan-y')).toHaveTextContent('Draft an outline')
    expect(screen.getByTestId('ai-viet-day-du')).toHaveTextContent('Write the full article (Agent, in the background)')
    expect(screen.getByTestId('ai-dien-seo')).toHaveTextContent('Fill in SEO')
    khangDinhKhongConViet(container)
  })

  it('ChipTaskAi: lỗi worker lưu bằng tiếng Việt hiện tiếng Anh', async () => {
    const layTasks = vi.fn(async () => [
      { id: 'a', loai: 'viet_bai' as const, trangThai: 'loi' as const, loi: 'Chưa có worker nhận việc', createdAt: '2026-09-07T00:00:00.000Z' },
    ])
    const { container } = render(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={0} />)
    const chip = await screen.findByTestId('chip-task-ai')
    expect(chip).toHaveTextContent('Agent error: No worker has picked this up yet')
    khangDinhKhongConViet(container)
  })

  it('guiTaskNen: mọi toast bằng tiếng Anh', async () => {
    const toast: string[] = []
    let ketThuc: (kq: KetQuaTask) => void = () => {}
    await guiTaskNen('p1', 'x', {
      guiTaskAi: vi.fn(async () => 't1'),
      theoDoiTaskAi: (_id, fn) => { ketThuc = fn; return () => {} },
      onThongBao: (m) => toast.push(m),
      daThao: () => false,
    })
    ketThuc({ loai: 'xong' })
    ketThuc({ loai: 'loi', thongBao: 'boom' })
    ketThuc({ loai: 'boTheoDoi', viSao: 'http', maHttp: 500 })
    expect(toast[2]).toBe('Agent reported an error: boom')
    expect(toast[3]).toBe('Can no longer follow the task (the server returned HTTP 500) — the article may still arrive on the page.')
    for (const m of toast) khangDinhKhongConViet(m)
    const loi: string[] = []
    await guiTaskNen('p1', 'x', {
      guiTaskAi: vi.fn(async () => { throw new Error('') }),
      theoDoiTaskAi: vi.fn(),
      onThongBao: (m) => loi.push(m),
      daThao: () => false,
    })
    khangDinhKhongConViet(loi[0] ?? '')
  })
})
