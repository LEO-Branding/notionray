import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { useXuatTrang } from './useXuatTrang'
import type { PageMeta } from '../collab/workspace'
import type { CollabDoc } from '../collab/docManager'

// Ghim thiết kế "cờ busy DÙNG CHUNG khoá cả hai đường xuất" (trước ở
// PageExportButtons, nay là hook để menu ⋯ dùng): export PDF treo lơ lửng →
// `dangBan` phải true, tức mọi nút gọi hook đều khoá. Tách state riêng từng
// đường là test này đỏ.
vi.mock('../blocknote/pdfExport', () => ({
  // Promise không bao giờ resolve — mô phỏng render PDF đang chạy dở.
  exportBlocksToPdfBlob: () => new Promise(() => {}),
}))
// Đường Markdown mock NHẸ và ĐẾM ĐƯỢC: ca guard bên dưới gọi thẳng
// `xuatMarkdown()` lúc PDF đang treo và đòi hàm này KHÔNG được chạy.
const exportBlocksToMarkdown = vi.hoisted(() => vi.fn(() => '# md'))
vi.mock('../blocknote/markdownExport', () => ({ exportBlocksToMarkdown }))
vi.mock('../collab/conversion', () => ({ fragmentToBlocks: () => [] }))
vi.mock('../utils/downloadBlob', () => ({ downloadBlob: vi.fn() }))

const pageMeta = { id: 'p1', title: 'Trang test', order: 0, createdAt: '2026-08-03T00:00:00.000Z' } as PageMeta

function collabGia(): CollabDoc {
  return { doc: new Y.Doc(), provider: null } as unknown as CollabDoc
}

type Hook = ReturnType<typeof useXuatTrang>

function BoThu({ onError, loRa }: { onError?: (m: string) => void; loRa?: (h: Hook) => void }) {
  const hook = useXuatTrang(pageMeta, collabGia(), onError)
  loRa?.(hook)
  return (
    <>
      <button type="button" data-testid="md" disabled={hook.dangBan} onClick={hook.xuatMarkdown}>MD</button>
      <button type="button" data-testid="pdf" disabled={hook.dangBan} onClick={hook.xuatPdf}>PDF</button>
    </>
  )
}

describe('useXuatTrang — cờ busy chung', () => {
  it('đang xuất PDF → dangBan = true, cả hai nút gọi hook đều bị khoá', async () => {
    const user = userEvent.setup()
    render(<BoThu />)

    expect(screen.getByTestId('pdf')).toBeEnabled()
    expect(screen.getByTestId('md')).toBeEnabled()

    await user.click(screen.getByTestId('pdf'))

    await waitFor(() => expect(screen.getByTestId('pdf')).toBeDisabled())
    expect(screen.getByTestId('md')).toBeDisabled()
  })

  // Nút `disabled` chặn click ở tầng DOM nên ca trên KHÔNG chạm tới guard
  // `busy !== null` trong `chay` — mutant xoá guard vẫn xanh. Ở đây gọi THẲNG
  // hàm của lần render mới nhất (như một caller không khoá nút): PDF treo →
  // `xuatMarkdown()` phải bị guard chặn trước cả bước nạp chunk. Mutant
  // `busy === kind` (khoá theo từng đường) cũng đỏ ở đây vì kind khác nhau.
  it('đang xuất PDF → gọi thẳng xuatMarkdown() bị guard nội bộ chặn, không sinh markdown', async () => {
    const user = userEvent.setup()
    let hook: Hook | null = null
    render(<BoThu loRa={(h) => { hook = h }} />)
    await user.click(screen.getByTestId('pdf'))
    await waitFor(() => expect(screen.getByTestId('md')).toBeDisabled())

    await act(async () => { hook!.xuatMarkdown() })
    // Cho vòng microtask của dynamic import (nếu guard bị bỏ) chạy hết.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(exportBlocksToMarkdown).not.toHaveBeenCalled()
  })
})
