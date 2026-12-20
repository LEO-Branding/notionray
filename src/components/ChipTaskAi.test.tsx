import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChipTaskAi from './ChipTaskAi'
import type { TaskTrang } from '../ai/taskTrang'

const t = (id: string, trangThai: TaskTrang['trangThai'], loi: string | null = null): TaskTrang =>
  ({ id, loai: 'viet_bai', trangThai, loi, createdAt: '2026-09-07T00:00:00.000Z' })

afterEach(() => { vi.useRealTimers() })

describe('ChipTaskAi', () => {
  it('task sống → chip ⏳ "Agent đang viết…" và poll mỗi interval; hết task sống → dừng poll', async () => {
    vi.useFakeTimers()
    const layTasks = vi.fn<(pageId: string) => Promise<TaskTrang[]>>()
      .mockResolvedValueOnce([t('a', 'dang_chay')])
      .mockResolvedValueOnce([t('a', 'dang_chay')])
      .mockResolvedValue([t('a', 'xong')])
    render(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={0} intervalMs={1000} />)
    await act(async () => { await Promise.resolve() })
    expect(screen.getByTestId('chip-task-ai')).toHaveTextContent('Agent đang viết')
    expect(screen.getByTestId('chip-task-ai')).toHaveAttribute('data-loai', 'dang_chay')
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(layTasks).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(layTasks).toHaveBeenCalledTimes(3)
    expect(screen.queryByTestId('chip-task-ai')).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(layTasks).toHaveBeenCalledTimes(3)
  })

  it('task lỗi mới nhất → chip ⚠️ kèm thông báo, bấm Ẩn thì biến mất', async () => {
    const layTasks = vi.fn(async () => [t('a', 'loi', 'Worker không phản hồi')])
    render(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={0} />)
    const chip = await screen.findByTestId('chip-task-ai')
    expect(chip).toHaveAttribute('data-loai', 'loi')
    expect(chip).toHaveTextContent('Agent lỗi: Worker không phản hồi')
    expect(screen.getByTestId('chip-task-ai-an')).toHaveAttribute('aria-label', 'Ẩn thông báo lỗi Agent')
    await userEvent.click(screen.getByTestId('chip-task-ai-an'))
    expect(screen.queryByTestId('chip-task-ai')).not.toBeInTheDocument()
  })

  // Nuốt lỗi mà giữ nguyên state cũ = chip NÓI DỐI: `coTaskSong` mãi `true`
  // nên `setInterval` quay 10 giây/lượt vô hạn, và chip vẫn "đang viết…" dù
  // task đã `loi` từ lâu trong DB (tắt Đồng bộ = thu hồi khoá → 401 mãi mãi).
  // `theoDoiTaskAi` cùng repo đã có `TRAN_HONG_LIEN_TIEP` đúng vì lý do này.
  it('poll hỏng liên tiếp tới trần → DỪNG poll và chip nói rõ không đọc được', async () => {
    vi.useFakeTimers()
    const layTasks = vi.fn<(pageId: string) => Promise<TaskTrang[]>>()
      .mockResolvedValueOnce([t('a', 'dang_chay')])
      .mockRejectedValue(new Error('mạng'))
    render(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={0} intervalMs={1000} />)
    await act(async () => { await Promise.resolve() })
    expect(screen.getByTestId('chip-task-ai')).toHaveAttribute('data-loai', 'dang_chay')

    // 10 lượt poll hỏng liên tiếp (trần dùng chung với theoDoiTaskAi).
    for (let i = 0; i < 10; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(screen.getByTestId('chip-task-ai')).toHaveAttribute('data-loai', 'mat-ket-noi')
    expect(screen.getByTestId('chip-task-ai')).toHaveTextContent('Không đọc được trạng thái Agent')

    const soLuot = layTasks.mock.calls.length
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(layTasks).toHaveBeenCalledTimes(soLuot)
  })

  it('một lượt hỏng xen giữa KHÔNG reset chip: thành công lại thì tiếp tục bình thường', async () => {
    vi.useFakeTimers()
    const layTasks = vi.fn<(pageId: string) => Promise<TaskTrang[]>>()
      .mockResolvedValueOnce([t('a', 'dang_chay')])
      .mockRejectedValueOnce(new Error('mạng'))
      .mockResolvedValue([t('a', 'xong')])
    render(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={0} intervalMs={1000} />)
    await act(async () => { await Promise.resolve() })
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(screen.getByTestId('chip-task-ai')).toHaveAttribute('data-loai', 'dang_chay')
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(screen.queryByTestId('chip-task-ai')).not.toBeInTheDocument()
  })

  // Khoá `clearInterval` của cleanup. KHÔNG assert cảnh báo "setState sau
  // unmount": React 18 đã bỏ cảnh báo đó, spy `console.error` ở đây chỉ tạo ảo
  // giác an toàn. Số lượt gọi đứng yên sau unmount mới là bằng chứng thật.
  it('unmount → dừng poll, lượt đang bay resolve muộn không gọi thêm', async () => {
    vi.useFakeTimers()
    let giai: (v: TaskTrang[]) => void = () => {}
    const layTasks = vi.fn<(pageId: string) => Promise<TaskTrang[]>>()
      .mockResolvedValueOnce([t('a', 'dang_chay')])
      .mockImplementationOnce(() => new Promise<TaskTrang[]>((r) => { giai = r }))
    const { unmount } = render(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={0} intervalMs={1000} />)
    await act(async () => { await Promise.resolve() })
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(layTasks).toHaveBeenCalledTimes(2)

    unmount()
    giai([t('a', 'xong')])
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(layTasks).toHaveBeenCalledTimes(2)
  })

  it('lamMoi đổi → fetch lại ngay; layTasks ném → không chip, không crash', async () => {
    const layTasks = vi.fn(async () => { throw new Error('mạng') })
    const { rerender } = render(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={0} />)
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByTestId('chip-task-ai')).not.toBeInTheDocument()
    rerender(<ChipTaskAi pageId="p1" layTasks={layTasks} lamMoi={1} />)
    await act(async () => { await Promise.resolve() })
    expect(layTasks).toHaveBeenCalledTimes(2)
  })
})
