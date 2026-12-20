import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptBlockConfig } from '../../schema'
import PromptBlockUI from './PromptBlockUI'
import { ghiPrompt, type PromptModel } from './promptModel'
import { KHOA_DICH, TRAN_KY_TU_URL } from './guiToiChat'
import { dangKyLuoi } from './luoiContext'
import type { PromptUploadFile } from './promptContext'

const MAU: PromptModel = {
  tieuDe: 'Phong cảnh', loai: 'anh', prompt: 'Bức tranh núi non', anh: '/api/files/abc', anhMo: 'data:image/jpeg;base64,AAAA', the: ['generate', '16:9'], nguon: 'leo-studio/generate-001', moHinh: '',
}

// `uploadFile` arrives as a PROP (from `PromptBlock.tsx`'s context bridge,
// see promptContext.ts), never a static import — a fresh spy per call unless
// the caller passes its own (to configure resolve/reject before firing the
// file input's change event).
function dung(m: PromptModel, suaDuoc: boolean, uploadFile: PromptUploadFile | null = vi.fn()) {
  return dungNguon(ghiPrompt(m), suaDuoc, uploadFile)
}

/** Same as `dung` but with a raw `source`, for sources that do not parse. */
function dungNguon(source: string, suaDuoc: boolean, uploadFile: PromptUploadFile | null = vi.fn()) {
  const updateBlock = vi.fn()
  const props = {
    block: { id: 'b1', type: 'prompt', props: { source }, children: [], content: undefined },
    editor: { isEditable: suaDuoc, updateBlock },
    uploadFile,
    contentRef: () => {},
  } as unknown as ReactCustomBlockRenderProps<PromptBlockConfig> & { uploadFile: PromptUploadFile | null }
  return { updateBlock, uploadFile, editor: props.editor, ...render(<PromptBlockUI {...props} />) }
}

describe('PromptBlockUI', () => {
  let writeText: ReturnType<typeof vi.fn>
  let open: ReturnType<typeof vi.fn>
  beforeEach(() => {
    vi.useFakeTimers()
    writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    open = vi.fn()
    vi.stubGlobal('open', open)
    localStorage.clear()
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('read-only: title, chips, prompt text, lazy thumbnail with blur placeholder, no inputs', () => {
    dung(MAU, false)
    expect(screen.getByTestId('prompt-tieu-de')).toHaveTextContent('Phong cảnh')
    expect(screen.getByText('Ảnh')).toBeInTheDocument()
    expect(screen.getByText('generate')).toBeInTheDocument()
    expect(screen.getByTestId('prompt-noi-dung')).toHaveTextContent('Bức tranh núi non')
    const img = screen.getByTestId('prompt-anh') as HTMLImageElement
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.alt).toBe('Phong cảnh')
    expect(img.parentElement?.getAttribute('style')).toContain('data:image/jpeg;base64,AAAA')
    expect(screen.queryByTestId('prompt-sua-tieu-de')).toBeNull()
    expect(screen.queryByTestId('prompt-sua-prompt')).toBeNull()
  })

  it('no thumbnail → no image column at all', () => {
    dung({ ...MAU, anh: '', anhMo: '' }, false)
    expect(screen.queryByTestId('prompt-anh')).toBeNull()
  })

  it('Chép copies the prompt and shows "Đã chép" for 1.5 s', async () => {
    dung(MAU, false)
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-chep')) })
    expect(writeText).toHaveBeenCalledWith('Bức tranh núi non')
    expect(screen.getByTestId('prompt-chep')).toHaveTextContent('Đã chép')
    act(() => { vi.advanceTimersByTime(1500) })
    expect(screen.getByTestId('prompt-chep')).toHaveTextContent('Chép')
  })

  it('clipboard failure shows "Không chép được" instead of throwing', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    dung(MAU, false)
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-chep')) })
    expect(screen.getByTestId('prompt-chep')).toHaveTextContent('Không chép được')
  })

  it('Gửi tới opens the last-used target (default ChatGPT) with ?q=', () => {
    dung(MAU, false)
    fireEvent.click(screen.getByTestId('prompt-gui'))
    expect(open).toHaveBeenCalledWith(`https://chatgpt.com/?q=${encodeURIComponent('Bức tranh núi non')}`, '_blank', 'noopener,noreferrer')
  })

  it('choosing Claude from the menu opens it and remembers it', () => {
    dung(MAU, false)
    fireEvent.click(screen.getByTestId('prompt-gui-menu'))
    fireEvent.click(screen.getByTestId('prompt-gui-claude'))
    expect(open).toHaveBeenCalledWith(`https://claude.ai/new?q=${encodeURIComponent('Bức tranh núi non')}`, '_blank', 'noopener,noreferrer')
    expect(localStorage.getItem(KHOA_DICH)).toBe('claude')
    expect(screen.getByTestId('prompt-gui')).toHaveTextContent('Gửi tới Claude')
  })

  it('Gemini: copies first and explains the paste step BEFORE the new tab takes focus', async () => {
    dung(MAU, false)
    fireEvent.click(screen.getByTestId('prompt-gui-menu'))
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui-gemini')) })
    expect(writeText).toHaveBeenCalledWith('Bức tranh núi non')
    // The tab opening at once would hide this page — and the hint with it.
    expect(open).not.toHaveBeenCalled()
    const hop = screen.getByTestId('prompt-huong-dan')
    expect(hop).toHaveTextContent('Đã chép prompt')
    expect(hop).toHaveTextContent('Ctrl+V')
    expect(hop).toHaveTextContent('Gemini')
    expect(localStorage.getItem(KHOA_DICH)).toBe('gemini')
    const mo = screen.getByTestId('prompt-huong-dan-mo')
    expect(mo).toHaveTextContent('Mở Gemini')
    expect(document.activeElement).toBe(mo)
    fireEvent.click(mo)
    expect(open).toHaveBeenCalledWith('https://gemini.google.com/app', '_blank', 'noopener,noreferrer')
    expect(screen.queryByTestId('prompt-huong-dan')).toBeNull()
  })

  it('paste hint: Huỷ and Escape close it without opening anything', async () => {
    dung(MAU, false)
    fireEvent.click(screen.getByTestId('prompt-gui-menu'))
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui-gemini')) })
    fireEvent.click(screen.getByTestId('prompt-huong-dan-huy'))
    expect(screen.queryByTestId('prompt-huong-dan')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui')) })
    const phim = vi.fn()
    document.addEventListener('keydown', phim)
    fireEvent.keyDown(screen.getByTestId('prompt-huong-dan-mo'), { key: 'Escape' })
    document.removeEventListener('keydown', phim)
    expect(screen.queryByTestId('prompt-huong-dan')).toBeNull()
    // Escape must not also reach the detail dialog's document listener, which
    // would close the dialog behind the hint.
    expect(phim).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
  })

  it('paste hint names ⌘V on a Mac', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
    dung(MAU, false)
    fireEvent.click(screen.getByTestId('prompt-gui-menu'))
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui-gemini')) })
    expect(screen.getByTestId('prompt-huong-dan')).toHaveTextContent('⌘V')
    vi.restoreAllMocks()
  })

  it('read-only: the image model shows as "Tạo bằng …", and nothing when unstated', () => {
    dung({ ...MAU, moHinh: 'Nano Banana 3 Pro' }, false)
    expect(screen.getByTestId('prompt-mo-hinh')).toHaveTextContent('Tạo bằng Nano Banana 3 Pro')
    cleanup()
    dung(MAU, false)
    expect(screen.queryByTestId('prompt-mo-hinh')).toBeNull()
  })

  it('editable: the image model field commits on blur', () => {
    const { updateBlock } = dung(MAU, true)
    const o = screen.getByTestId('prompt-sua-mo-hinh') as HTMLInputElement
    fireEvent.change(o, { target: { value: 'Flux 2' } })
    fireEvent.blur(o)
    expect(updateBlock).toHaveBeenLastCalledWith(expect.anything(), { props: { source: ghiPrompt({ ...MAU, moHinh: 'Flux 2' }) } })
  })

  it('long prompt: copies first, shows the paste hint, and opens the plain home page from it', async () => {
    dung({ ...MAU, prompt: 'x'.repeat(TRAN_KY_TU_URL + 1) }, false)
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui')) })
    expect(writeText).toHaveBeenCalledWith('x'.repeat(TRAN_KY_TU_URL + 1))
    expect(open).not.toHaveBeenCalled()
    expect(screen.getByTestId('prompt-huong-dan')).toHaveTextContent('ChatGPT')
    fireEvent.click(screen.getByTestId('prompt-huong-dan-mo'))
    expect(open).toHaveBeenCalledWith('https://chatgpt.com/', '_blank', 'noopener,noreferrer')
  })

  it('editable: title/prompt/loai commit on blur through editor.updateBlock with the full model', () => {
    const { updateBlock } = dung(MAU, true)
    const tieuDe = screen.getByTestId('prompt-sua-tieu-de') as HTMLInputElement
    fireEvent.change(tieuDe, { target: { value: 'Tên mới' } })
    fireEvent.blur(tieuDe)
    expect(updateBlock).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'b1' }), { props: { source: ghiPrompt({ ...MAU, tieuDe: 'Tên mới' }) } })
    const loai = screen.getByTestId('prompt-sua-loai') as HTMLSelectElement
    fireEvent.change(loai, { target: { value: 'video' } })
    expect(updateBlock).toHaveBeenLastCalledWith(expect.anything(), { props: { source: ghiPrompt({ ...MAU, loai: 'video' }) } })
  })

  it('editable: blur without a change does not dispatch', () => {
    const { updateBlock } = dung(MAU, true)
    fireEvent.blur(screen.getByTestId('prompt-sua-prompt'))
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('editable: pasting an image URL sets anh and clears anhMo', () => {
    const { updateBlock } = dung(MAU, true)
    const url = screen.getByTestId('prompt-sua-anh-url') as HTMLInputElement
    fireEvent.change(url, { target: { value: 'https://example.com/a.jpg' } })
    fireEvent.blur(url)
    expect(updateBlock).toHaveBeenLastCalledWith(expect.anything(), { props: { source: ghiPrompt({ ...MAU, anh: 'https://example.com/a.jpg', anhMo: '' }) } })
  })

  it('editable: uploading a file sets anh from uploadFile and clears anhMo', async () => {
    const uploadFile = vi.fn<PromptUploadFile>().mockResolvedValueOnce('/api/files/new')
    const { updateBlock } = dung(MAU, true, uploadFile)
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    await act(async () => {
      fireEvent.change(screen.getByTestId('prompt-sua-anh-file'), { target: { files: [file] } })
    })
    expect(uploadFile).toHaveBeenCalledWith(file)
    expect(updateBlock).toHaveBeenLastCalledWith(expect.anything(), { props: { source: ghiPrompt({ ...MAU, anh: '/api/files/new', anhMo: '' }) } })
  })

  it('editable: upload failure shows a dedicated error next to the upload control, not on "Gửi tới"', async () => {
    const uploadFile = vi.fn<PromptUploadFile>().mockRejectedValueOnce(new Error('quá lớn'))
    const { updateBlock } = dung(MAU, true, uploadFile)
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    await act(async () => {
      fireEvent.change(screen.getByTestId('prompt-sua-anh-file'), { target: { files: [file] } })
    })
    // The upload function's own message (quota, size, missing key — already
    // Vietnamese, see files/fileUpload.ts) is what the user needs to act on.
    expect(screen.getByTestId('prompt-loi-anh')).toHaveTextContent('quá lớn')
    expect(updateBlock).not.toHaveBeenCalled()
    expect(screen.getByTestId('prompt-gui')).toHaveTextContent('Gửi tới ChatGPT')
    act(() => { vi.advanceTimersByTime(3000) })
    expect(screen.queryByTestId('prompt-loi-anh')).toBeNull()
  })

  it('editable: an upload rejecting without a message falls back to the generic error', async () => {
    const uploadFile = vi.fn<PromptUploadFile>().mockRejectedValueOnce(new Error(''))
    dung(MAU, true, uploadFile)
    await act(async () => {
      fireEvent.change(screen.getByTestId('prompt-sua-anh-file'), { target: { files: [new File(['x'], 'a.png')] } })
    })
    expect(screen.getByTestId('prompt-loi-anh')).toHaveTextContent('Không tải ảnh lên được')
  })

  it('editable: uploading with no upload context shows the same dedicated error', async () => {
    const { updateBlock } = dung(MAU, true, null)
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    await act(async () => {
      fireEvent.change(screen.getByTestId('prompt-sua-anh-file'), { target: { files: [file] } })
    })
    expect(screen.getByTestId('prompt-loi-anh')).toHaveTextContent('Không tải ảnh lên được')
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('editable: an upload finishing after the source changed keeps the newer field', async () => {
    let resolveUpload: (url: string) => void = () => {}
    const uploadFile = vi.fn<PromptUploadFile>().mockImplementationOnce(() => new Promise((resolve) => { resolveUpload = resolve }))
    const { updateBlock, rerender } = dung(MAU, true, uploadFile)
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('prompt-sua-anh-file'), { target: { files: [file] } })

    // Source changes (another commit, or a remote edit) WHILE the upload is in flight.
    const moiSau: PromptModel = { ...MAU, tieuDe: 'Đã đổi' }
    const props2 = {
      block: { id: 'b1', type: 'prompt', props: { source: ghiPrompt(moiSau) }, children: [], content: undefined },
      editor: { isEditable: true, updateBlock },
      uploadFile,
      contentRef: () => {},
    } as unknown as ReactCustomBlockRenderProps<PromptBlockConfig> & { uploadFile: PromptUploadFile | null }
    rerender(<PromptBlockUI {...props2} />)

    await act(async () => { resolveUpload('/api/files/new') })
    expect(updateBlock).toHaveBeenLastCalledWith(
      expect.anything(),
      { props: { source: ghiPrompt({ ...moiSau, anh: '/api/files/new', anhMo: '' }) } },
    )
  })

  it('long prompt: a failing clipboard says so, and "Chép thử lại" can recover', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    dung({ ...MAU, prompt: 'x'.repeat(TRAN_KY_TU_URL + 1) }, false)
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui')) })
    const hop = screen.getByTestId('prompt-huong-dan')
    expect(hop).toHaveTextContent('Chưa chép được prompt')
    expect(hop).not.toHaveTextContent('Đã chép prompt')
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-huong-dan-chep-lai')) })
    expect(writeText).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('prompt-huong-dan')).toHaveTextContent('Đã chép prompt')
    expect(screen.queryByTestId('prompt-huong-dan-chep-lai')).toBeNull()
  })

  it('paste hint: a popup blocked on "Mở …" says so on the send button', async () => {
    open.mockReturnValueOnce(null)
    dung({ ...MAU, prompt: 'x'.repeat(TRAN_KY_TU_URL + 1) }, false)
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui')) })
    fireEvent.click(screen.getByTestId('prompt-huong-dan-mo'))
    expect(screen.getByTestId('prompt-gui')).toHaveTextContent('Trình duyệt chặn cửa sổ mới')
  })

  it('popup blocked by the browser: says so for 3 s and never touches the clipboard', async () => {
    open.mockReturnValueOnce(null)
    dung(MAU, false)
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui')) })
    expect(screen.getByTestId('prompt-gui')).toHaveTextContent('Trình duyệt chặn cửa sổ mới')
    expect(writeText).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(3000) })
    expect(screen.getByTestId('prompt-gui')).toHaveTextContent('Gửi tới ChatGPT')
  })

  it('malformed source: the raw text stays visible and no blur overwrites it', () => {
    const hong = '{"tieuDe":"Thẻ hỏng", đây không phải JSON'
    const { updateBlock } = dungNguon(hong, true)
    expect(screen.getByTestId('prompt-source-hong')).toHaveTextContent('đây không phải JSON')
    for (const id of ['prompt-sua-tieu-de', 'prompt-sua-prompt', 'prompt-sua-anh-url']) {
      const el = screen.getByTestId(id)
      fireEvent.change(el, { target: { value: 'giá trị mới' } })
      fireEvent.blur(el)
    }
    fireEvent.change(screen.getByTestId('prompt-sua-loai'), { target: { value: 'video' } })
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('malformed source: every field and the upload control are disabled, so typed text is not silently discarded', async () => {
    const uploadFile = vi.fn<PromptUploadFile>().mockResolvedValueOnce('/api/files/new')
    const { updateBlock } = dungNguon('{"tieuDe":"Thẻ hỏng", đây không phải JSON', true, uploadFile)
    for (const id of ['prompt-sua-tieu-de', 'prompt-sua-prompt', 'prompt-sua-anh-url', 'prompt-sua-loai', 'prompt-sua-anh-nut', 'prompt-sua-anh-file']) {
      expect(screen.getByTestId(id), id).toBeDisabled()
    }
    // Even if a change event reaches the hidden input, no bytes are sent.
    await act(async () => {
      fireEvent.change(screen.getByTestId('prompt-sua-anh-file'), { target: { files: [new File(['x'], 'a.png')] } })
    })
    expect(uploadFile).not.toHaveBeenCalled()
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('editable: an unsafe thumbnail URL typed in the field is refused with a visible error, not persisted raw', () => {
    const { updateBlock } = dung(MAU, true)
    const url = screen.getByTestId('prompt-sua-anh-url') as HTMLInputElement
    fireEvent.change(url, { target: { value: 'javascript:alert(1)' } })
    fireEvent.blur(url)
    expect(updateBlock).not.toHaveBeenCalled()
    expect(screen.getByTestId('prompt-loi-anh')).toHaveTextContent('URL ảnh không hợp lệ')
    // The draft stays so the user can correct it; the stored value is untouched.
    expect(url.value).toBe('javascript:alert(1)')
    fireEvent.change(url, { target: { value: 'https://example.com/ok.jpg' } })
    fireEvent.blur(url)
    expect(updateBlock).toHaveBeenLastCalledWith(expect.anything(), { props: { source: ghiPrompt({ ...MAU, anh: 'https://example.com/ok.jpg', anhMo: '' }) } })
  })

  it('read-only: "Xem thêm" appears only when the 3-line clamp actually cuts text, and expands it', () => {
    // jsdom has no layout: drive the measurement the component reads.
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120)
    const clientHeight = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60)
    try {
      dung(MAU, false)
      const nut = screen.getByTestId('prompt-xem-them')
      expect(nut).toHaveTextContent('Xem thêm')
      expect(screen.getByTestId('prompt-noi-dung')).not.toHaveAttribute('data-bung')
      fireEvent.click(nut)
      expect(screen.getByTestId('prompt-noi-dung')).toHaveAttribute('data-bung', '1')
      expect(screen.getByTestId('prompt-xem-them')).toHaveTextContent('Thu gọn')
      cleanup()
      clientHeight.mockReturnValue(120)
      dung(MAU, false)
      expect(screen.queryByTestId('prompt-xem-them')).toBeNull()
    } finally {
      scrollHeight.mockRestore()
      clientHeight.mockRestore()
    }
  })

  it('a block just inserted from the slash menu (source "") still commits normally', () => {
    const { updateBlock } = dungNguon('', true)
    expect(screen.queryByTestId('prompt-source-hong')).toBeNull()
    const tieuDe = screen.getByTestId('prompt-sua-tieu-de') as HTMLInputElement
    fireEvent.change(tieuDe, { target: { value: 'Thẻ mới' } })
    fireEvent.blur(tieuDe)
    expect(updateBlock).toHaveBeenCalledWith(expect.anything(), {
      props: { source: ghiPrompt({ tieuDe: 'Thẻ mới', loai: 'anh', prompt: '', anh: '', anhMo: '', the: [], nguon: '', moHinh: '' }) },
    })
  })

  it('editable: "Tải ảnh…" is a real button that opens the hidden file input', () => {
    dung(MAU, true)
    const input = screen.getByTestId('prompt-sua-anh-file') as HTMLInputElement
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    const nut = screen.getByTestId('prompt-sua-anh-nut')
    expect(nut.tagName).toBe('BUTTON')
    fireEvent.click(nut)
    expect(click).toHaveBeenCalled()
  })

  it('unsafe thumbnail URL in the source never reaches href/src', () => {
    dungNguon(JSON.stringify({ ...MAU, anh: 'javascript:alert(1)', anhMo: 'data:image/svg+xml,%3Csvg%3E' }), false)
    expect(screen.queryByTestId('prompt-anh')).toBeNull()
  })

  it('the blur placeholder is quoted inside url(), with quotes escaped', () => {
    dung(MAU, false)
    expect(screen.getByTestId('prompt-anh').parentElement?.getAttribute('style'))
      .toContain('url("data:image/jpeg;base64,AAAA")')
    cleanup()
    // A relative URL passes the scheme allowlist and may carry a quote.
    dung({ ...MAU, anhMo: '/api/files/a".jpg' }, false)
    expect(screen.getByTestId('prompt-anh').parentElement?.getAttribute('style'))
      .toContain('url("/api/files/a\\".jpg")')
  })

  it('"Gửi tới ▾" chevron announces the menu it opens', () => {
    dung(MAU, false)
    expect(screen.getByTestId('prompt-gui-menu')).toHaveAttribute('aria-haspopup', 'menu')
  })

  it('duplicate tags render once each instead of collapsing on a shared key', () => {
    dung({ ...MAU, the: ['16:9', '16:9'] }, false)
    expect(screen.getAllByText('16:9')).toHaveLength(2)
  })

  it('"Gửi tới ▾" menu closes on outside mousedown', () => {
    dung(MAU, false)
    fireEvent.click(screen.getByTestId('prompt-gui-menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('a grid registered for this editor collapses the card to a marker; another editor is untouched', () => {
    const { editor } = dung(MAU, true)
    expect(screen.getByTestId('prompt-block')).toBeInTheDocument()

    // The grid of ANOTHER editor (the version-history panel mounts a second
    // one) must not blank this card.
    const huyLa = dangKyLuoi({})
    expect(screen.getByTestId('prompt-block')).toBeInTheDocument()

    let huy = () => {}
    act(() => { huy = dangKyLuoi(editor as unknown as object) })
    expect(screen.queryByTestId('prompt-block')).toBeNull()
    expect(screen.getByTestId('prompt-the-an')).toBeInTheDocument()

    act(() => { huy() })
    expect(screen.getByTestId('prompt-block')).toBeInTheDocument()
    huyLa()
  })

  it.each([
    ['empty (fresh from the slash menu)', ''],
    ['broken', '{not json'],
  ])('a grid on the page does NOT collapse a card it cannot draw: %s', (_ten, source) => {
    const { editor } = dungNguon(source, true)
    let huy = () => {}
    act(() => { huy = dangKyLuoi(editor as unknown as object) })
    expect(screen.queryByTestId('prompt-the-an')).toBeNull()
    expect(screen.getByTestId('prompt-block')).toBeInTheDocument()
    if (source !== '') expect(screen.getByTestId('prompt-source-hong')).toHaveTextContent(source)
    act(() => { huy() })
  })

  it('editable: pasting a screenshot into the thumbnail row uploads it and commits the URL', async () => {
    const uploadFile = vi.fn().mockResolvedValue('/api/files/dan')
    const { updateBlock } = dung(MAU, true, uploadFile)
    const file = new File([new Uint8Array([1])], 'anh.png', { type: 'image/png' })
    await act(async () => {
      fireEvent.paste(screen.getByTestId('prompt-sua-anh'), {
        clipboardData: {
          getData: () => '',
          items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }],
        },
      })
    })
    expect(uploadFile).toHaveBeenCalledWith(file)
    expect(updateBlock).toHaveBeenLastCalledWith(expect.anything(), {
      props: { source: ghiPrompt({ ...MAU, anh: '/api/files/dan', anhMo: '' }) },
    })
  })

  it('editable: pasting text into the thumbnail row uploads nothing', async () => {
    const uploadFile = vi.fn()
    const { updateBlock } = dung(MAU, true, uploadFile)
    await act(async () => {
      fireEvent.paste(screen.getByTestId('prompt-sua-anh'), {
        clipboardData: { getData: () => '/api/files/go-tay', items: [] },
      })
    })
    expect(uploadFile).not.toHaveBeenCalled()
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('a card whose source is broken ignores a pasted image too', async () => {
    const uploadFile = vi.fn()
    dungNguon('{hong', true, uploadFile)
    const file = new File([new Uint8Array([1])], 'anh.png', { type: 'image/png' })
    await act(async () => {
      fireEvent.paste(screen.getByTestId('prompt-sua-anh'), {
        clipboardData: { getData: () => '', items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
      })
    })
    expect(uploadFile).not.toHaveBeenCalled()
  })

  describe('"Gửi tới ▾" menu direction', () => {
    // A scroll container spanning y 0–300; the chevron cluster sits at y 250–280.
    function moTrongKhung(menuCao: number) {
      const khung = document.createElement('div')
      khung.style.overflowY = 'auto'
      document.body.appendChild(khung)
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const hop = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) })
        if (this === khung) return hop(0, 300)
        if (this.classList.contains('prompt-gui-cum')) return hop(250, 280)
        if (this.classList.contains('prompt-menu')) return hop(282, 282 + menuCao)
        return hop(0, 0)
      })
      const updateBlock = vi.fn()
      const props = {
        block: { id: 'b1', type: 'prompt', props: { source: ghiPrompt(MAU) }, children: [], content: undefined },
        editor: { isEditable: false, updateBlock },
        uploadFile: null,
        contentRef: () => {},
      } as unknown as ReactCustomBlockRenderProps<PromptBlockConfig> & { uploadFile: PromptUploadFile | null }
      render(<PromptBlockUI {...props} />, { container: khung })
      fireEvent.click(screen.getByTestId('prompt-gui-menu'))
      return screen.getByRole('menu')
    }
    afterEach(() => { vi.restoreAllMocks(); cleanup() })

    it('flips above the button when the scroll container would clip it below', () => {
      expect(moTrongKhung(120)).toHaveAttribute('data-huong', 'len')
    })

    it('stays below when it fits', () => {
      expect(moTrongKhung(10)).not.toHaveAttribute('data-huong')
    })
  })

  it('"Gửi tới ▾" menu closes on Escape', () => {
    dung(MAU, false)
    fireEvent.click(screen.getByTestId('prompt-gui-menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
