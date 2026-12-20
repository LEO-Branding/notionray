import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptLuoiConfig } from '../../schema'
import PromptLuoiUI from './PromptLuoiUI'
import { ghiPrompt, type PromptModel } from './promptModel'
import { ghiLuoi, TIEN_TO_KHOA_TAB } from './luoiModel'
import { coLuoi } from './luoiContext'
import type { PromptUploadFile } from './promptContext'

function the(tieuDe: string, p: Partial<PromptModel> = {}): PromptModel {
  return { tieuDe, loai: 'anh', prompt: `prompt ${tieuDe}`, anh: '', anhMo: '', the: [], nguon: '', moHinh: '', ...p }
}

function blockThe(id: string, m: PromptModel) {
  return { id, type: 'prompt', props: { source: ghiPrompt(m) }, children: [] }
}

const CARDS = [
  blockThe('a', the('Logo A', { the: ['batch-logo'] })),
  blockThe('b', the('Ảnh B', { the: ['generate'], anh: '/api/files/b', anhMo: 'data:image/jpeg;base64,AA' })),
  blockThe('c', the('Logo C', { the: ['batch-logo'] })),
  blockThe('d', the('Tay không thẻ')),
]

function dung(
  opt: { suaDuoc?: boolean; source?: string; blocks?: unknown[]; uploadFile?: PromptUploadFile | null; luoi?: boolean } = {},
) {
  const blocks = opt.blocks ?? [{ id: 'luoi', type: 'promptluoi', props: { source: '' }, children: [] }, ...CARDS]
  const updateBlock = vi.fn()
  const removeBlocks = vi.fn()
  const insertBlocks = vi.fn().mockReturnValue([{ id: 'moi' }])
  const editor = {
    isEditable: opt.suaDuoc ?? true,
    document: blocks,
    onChange: vi.fn().mockReturnValue(() => {}),
    getBlock: (id: string) => blocks.find((b) => (b as { id: string }).id === id),
    updateBlock,
    removeBlocks,
    insertBlocks,
  }
  const props = {
    block: { id: 'luoi', type: 'promptluoi', props: { source: opt.source ?? '' }, children: [], content: undefined },
    editor,
    uploadFile: opt.uploadFile ?? vi.fn(),
    contentRef: () => {},
  } as unknown as ReactCustomBlockRenderProps<PromptLuoiConfig> & { uploadFile: PromptUploadFile | null }
  const r = render(<PromptLuoiUI {...props} />)
  // In the editor the grid is opt-in; most cases below are about the grid
  // itself, so they switch it on unless told not to.
  if (editor.isEditable && opt.luoi !== false) fireEvent.click(screen.getByTestId('prompt-luoi-bat'))
  return { editor, updateBlock, removeBlocks, insertBlocks, ...r }
}

describe('PromptLuoiUI', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { cleanup() })

  it('editor: cards stay inline by default — no grid, no collapse, just a switch with the count', () => {
    const { editor } = dung({ luoi: false })
    expect(screen.queryByTestId('prompt-luoi-o-ds')).toBeNull()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(coLuoi(editor as unknown as object)).toBe(false)
    expect(screen.getByTestId('prompt-luoi-bat')).toHaveTextContent('Xem dạng lưới')
    expect(screen.getByTestId('prompt-luoi-dem')).toHaveTextContent('4 thẻ')
  })

  it('editor: the switch turns the grid on (cards collapse) and back off', () => {
    const { editor } = dung({ luoi: false })
    fireEvent.click(screen.getByTestId('prompt-luoi-bat'))
    expect(screen.getAllByTestId(/^prompt-o-/)).toHaveLength(4)
    expect(coLuoi(editor as unknown as object)).toBe(true)
    fireEvent.click(screen.getByTestId('prompt-luoi-bat'))
    expect(screen.queryByTestId('prompt-luoi-o-ds')).toBeNull()
    expect(coLuoi(editor as unknown as object)).toBe(false)
  })

  it('read-only (the /p/ page): the grid shows straight away, with no switch', () => {
    const { editor } = dung({ suaDuoc: false })
    expect(screen.getAllByTestId(/^prompt-o-/)).toHaveLength(4)
    expect(coLuoi(editor as unknown as object)).toBe(true)
    expect(screen.queryByTestId('prompt-luoi-bat')).toBeNull()
  })

  it('the detail dialog renders on document.body, outside the block, so it covers the sticky topbar', () => {
    const { container } = dung()
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    const nen = screen.getByTestId('prompt-chitiet-nen')
    expect(nen.parentElement).toBe(document.body)
    expect(container.contains(nen)).toBe(false)
  })

  it('one tab per group with its count, plus "Tất cả"', () => {
    dung()
    expect(screen.getByTestId('prompt-luoi-tab-*')).toHaveTextContent('Tất cả 4')
    expect(screen.getByTestId('prompt-luoi-tab-batch-logo')).toHaveTextContent('Logo 2')
    expect(screen.getByTestId('prompt-luoi-tab-generate')).toHaveTextContent('Tạo ảnh tự do 1')
    expect(screen.getByTestId('prompt-luoi-tab-khac')).toHaveTextContent('Khác 1')
  })

  it('every card shows under "Tất cả"; picking a tab filters the grid', () => {
    dung()
    expect(screen.getAllByTestId(/^prompt-o-/)).toHaveLength(4)
    fireEvent.click(screen.getByTestId('prompt-luoi-tab-batch-logo'))
    const o = screen.getAllByTestId(/^prompt-o-/)
    expect(o.map((e) => e.getAttribute('data-testid'))).toEqual(['prompt-o-a', 'prompt-o-c'])
  })

  it('the chosen tab is remembered per block, in localStorage, never in the document', () => {
    const { updateBlock } = dung()
    fireEvent.click(screen.getByTestId('prompt-luoi-tab-generate'))
    expect(localStorage.getItem(`${TIEN_TO_KHOA_TAB}luoi`)).toBe('generate')
    expect(updateBlock).not.toHaveBeenCalled()
  })

  it('a remembered tab whose group is gone falls back to "Tất cả" instead of an empty grid', () => {
    localStorage.setItem(`${TIEN_TO_KHOA_TAB}luoi`, 'da-xoa')
    dung()
    expect(screen.getByTestId('prompt-luoi-tab-*')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByTestId(/^prompt-o-/)).toHaveLength(4)
  })

  it('arrow keys move between tabs (roving tabindex)', () => {
    dung()
    const tatCa = screen.getByTestId('prompt-luoi-tab-*')
    expect(tatCa).toHaveAttribute('tabindex', '0')
    fireEvent.keyDown(tatCa, { key: 'ArrowRight' })
    expect(screen.getByTestId('prompt-luoi-tab-batch-logo')).toHaveAttribute('aria-selected', 'true')
    expect(tatCa).toHaveAttribute('tabindex', '-1')
  })

  it('the grid registers itself so the cards collapse, and unregisters on unmount', () => {
    const { editor, unmount } = dung()
    expect(coLuoi(editor as unknown as object)).toBe(true)
    unmount()
    expect(coLuoi(editor as unknown as object)).toBe(false)
  })

  it('a thumbnail renders at its own ratio: blur layer plus the real image, no crop', () => {
    dung()
    const img = screen.getByTestId('prompt-anh') as HTMLImageElement
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.previousElementSibling?.getAttribute('src')).toBe('data:image/jpeg;base64,AA')
    // Cards with no thumbnail show the prompt itself, not an empty grey box.
    const chu = screen.getAllByTestId('prompt-chu')
    expect(chu).toHaveLength(3)
    expect(chu[0]).toHaveTextContent('prompt Logo A')
  })

  it('a cell names the image model over its thumbnail; a card without one shows no label', () => {
    dung({ blocks: [
      { id: 'luoi', type: 'promptluoi', props: { source: '' }, children: [] },
      blockThe('b', the('Ảnh B', { anh: '/api/files/b', moHinh: 'Nano Banana 3 Pro' })),
      blockThe('d', the('Tay không thẻ')),
    ] })
    const nhan = screen.getByTestId('prompt-o-b').querySelector('[data-testid="prompt-o-mo-hinh"]')
    expect(nhan).toHaveTextContent('Nano Banana 3 Pro')
    expect(nhan).toHaveAttribute('title', 'Tạo bằng Nano Banana 3 Pro')
    expect(screen.getByTestId('prompt-o-d').querySelector('[data-testid="prompt-o-mo-hinh"]')).toBeNull()
  })

  it('the dialog shows the image model read-only and lets an editor change it', () => {
    const blocks = [
      { id: 'luoi', type: 'promptluoi', props: { source: '' }, children: [] },
      blockThe('b', the('Ảnh B', { anh: '/api/files/b', moHinh: 'Nano Banana 3 Pro' })),
    ]
    dung({ suaDuoc: false, blocks })
    fireEvent.click(screen.getByTestId('prompt-o-b'))
    expect(screen.getByTestId('prompt-chitiet-mo-hinh')).toHaveTextContent('Tạo bằng Nano Banana 3 Pro')
    cleanup()
    const { updateBlock } = dung({ blocks })
    fireEvent.click(screen.getByTestId('prompt-o-b'))
    const o = screen.getByTestId('prompt-chitiet-mo-hinh') as HTMLInputElement
    expect(o).toHaveValue('Nano Banana 3 Pro')
    fireEvent.change(o, { target: { value: 'Imagen 4' } })
    fireEvent.blur(o)
    expect(updateBlock).toHaveBeenCalledWith('b', {
      props: { source: ghiPrompt(the('Ảnh B', { anh: '/api/files/b', moHinh: 'Imagen 4' })) },
    })
  })

  it('opening a cell shows the whole prompt; Đóng closes it', () => {
    dung()
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    expect(screen.getByTestId('prompt-chitiet-prompt')).toHaveValue('prompt Logo A')
    fireEvent.click(screen.getByTestId('prompt-chitiet-dong'))
    expect(screen.queryByTestId('prompt-chitiet')).toBeNull()
  })

  it('editing in the dialog commits to the SOURCE block, not to the grid block', () => {
    const { updateBlock } = dung()
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    const tieuDe = screen.getByTestId('prompt-chitiet-tieu-de') as HTMLInputElement
    fireEvent.change(tieuDe, { target: { value: 'Logo A2' } })
    fireEvent.blur(tieuDe)
    expect(updateBlock).toHaveBeenCalledWith('a', {
      props: { source: ghiPrompt({ ...the('Logo A', { the: ['batch-logo'] }), tieuDe: 'Logo A2' }) },
    })
  })

  it('tags edited in the dialog decide the tab the card lands in', () => {
    const { updateBlock } = dung()
    fireEvent.click(screen.getByTestId('prompt-o-d'))
    const oThe = screen.getByTestId('prompt-chitiet-the') as HTMLInputElement
    fireEvent.change(oThe, { target: { value: 'generate, 16:9' } })
    fireEvent.blur(oThe)
    expect(updateBlock).toHaveBeenCalledWith('d', {
      props: { source: ghiPrompt(the('Tay không thẻ', { the: ['generate', '16:9'] })) },
    })
  })

  it('the tag field keeps the comma and the space being typed, so a second, multi-word tag is possible', () => {
    const { updateBlock } = dung()
    fireEvent.click(screen.getByTestId('prompt-o-d'))
    const oThe = screen.getByTestId('prompt-chitiet-the') as HTMLInputElement
    fireEvent.change(oThe, { target: { value: 'Logo,' } })
    expect(oThe).toHaveValue('Logo,')
    fireEvent.change(oThe, { target: { value: 'Logo, Ảnh ' } })
    expect(oThe).toHaveValue('Logo, Ảnh ')
    fireEvent.change(oThe, { target: { value: 'Logo, Ảnh bé' } })
    fireEvent.blur(oThe)
    expect(updateBlock).toHaveBeenCalledWith('d', {
      props: { source: ghiPrompt(the('Tay không thẻ', { the: ['Logo', 'Ảnh bé'] })) },
    })
  })

  it.each([
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['a backdrop click', () => fireEvent.mouseDown(screen.getByTestId('prompt-chitiet-nen'))],
  ])('closing with %s commits the field still being edited', (_ten, dongLai) => {
    const { updateBlock } = dung()
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    fireEvent.change(screen.getByTestId('prompt-chitiet-prompt'), { target: { value: 'prompt mới' } })
    fireEvent.change(screen.getByTestId('prompt-chitiet-the'), { target: { value: 'batch-logo, 16:9' } })
    fireEvent.change(screen.getByTestId('prompt-chitiet-mo-hinh'), { target: { value: 'Flux 2' } })
    dongLai()
    expect(screen.queryByTestId('prompt-chitiet')).toBeNull()
    expect(updateBlock).toHaveBeenCalledWith('a', {
      props: { source: ghiPrompt(the('Logo A', { the: ['batch-logo', '16:9'], prompt: 'prompt mới', moHinh: 'Flux 2' })) },
    })
  })

  it('a document change elsewhere on the page does not wipe the draft in the dialog', () => {
    const { editor } = dung()
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    const prompt = screen.getByTestId('prompt-chitiet-prompt')
    fireEvent.change(prompt, { target: { value: 'đang gõ dở' } })
    // Every `editor.onChange` makes the grid re-scan and hand the dialog a new
    // (equal) model object.
    const nghe = editor.onChange.mock.calls.map((c) => c[0] as () => void)
    expect(nghe.length).toBeGreaterThan(0)
    act(() => { for (const f of nghe) f() })
    expect(prompt).toHaveValue('đang gõ dở')
  })

  it('a thumbnail that fails to load says so instead of staying a blur forever', () => {
    dung()
    const o = screen.getByTestId('prompt-o-b')
    fireEvent.error(o.querySelector('[data-testid="prompt-anh"]') as HTMLImageElement)
    expect(o.querySelector('[data-testid="prompt-anh-loi"]')).toHaveTextContent('Không tải được ảnh')
    expect(o.querySelector('.prompt-anh-mo')).toBeNull()
  })

  it('Xoá thẻ removes the source block and closes the dialog', () => {
    const { removeBlocks } = dung()
    fireEvent.click(screen.getByTestId('prompt-o-c'))
    fireEvent.click(screen.getByTestId('prompt-chitiet-xoa'))
    expect(removeBlocks).toHaveBeenCalledWith(['c'])
    expect(screen.queryByTestId('prompt-chitiet')).toBeNull()
  })

  it('"+ Thêm thẻ" inserts a card tagged with the active group and opens it', () => {
    const { insertBlocks } = dung()
    fireEvent.click(screen.getByTestId('prompt-luoi-tab-batch-logo'))
    fireEvent.click(screen.getByTestId('prompt-luoi-them'))
    expect(insertBlocks).toHaveBeenCalledWith(
      [{ type: 'prompt', props: { source: ghiPrompt({ tieuDe: '', loai: 'anh', prompt: '', anh: '', anhMo: '', the: ['batch-logo'], nguon: '', moHinh: '' }) } }],
      expect.objectContaining({ id: 'luoi' }),
      'after',
    )
  })

  it('"+ Thêm thẻ" under "Tất cả" (or "Khác") leaves the card untagged', () => {
    const { insertBlocks } = dung()
    fireEvent.click(screen.getByTestId('prompt-luoi-them'))
    expect(insertBlocks.mock.calls[0][0][0].props.source).toBe(
      ghiPrompt({ tieuDe: '', loai: 'anh', prompt: '', anh: '', anhMo: '', the: [], nguon: '', moHinh: '' }),
    )
  })

  it('pasting a screenshot in the dialog uploads it and commits the URL', async () => {
    const uploadFile = vi.fn().mockResolvedValue('/api/files/dan')
    const { updateBlock } = dung({ uploadFile })
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    const file = new File([new Uint8Array([1])], 'x.png', { type: 'image/png' })
    await act(async () => {
      fireEvent.paste(screen.getByTestId('prompt-chitiet-anh-hang'), {
        clipboardData: { getData: () => '', items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
      })
    })
    expect(uploadFile).toHaveBeenCalledWith(file)
    expect(updateBlock).toHaveBeenCalledWith('a', {
      props: { source: ghiPrompt(the('Logo A', { the: ['batch-logo'], anh: '/api/files/dan' })) },
    })
  })

  it('read-only: no title input, no "+ Thêm thẻ", no delete — Chép and Gửi tới stay', () => {
    dung({ suaDuoc: false })
    expect(screen.queryByTestId('prompt-luoi-them')).toBeNull()
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    expect(screen.queryByTestId('prompt-chitiet-xoa')).toBeNull()
    expect(screen.getByTestId('prompt-chitiet-prompt')).toHaveTextContent('prompt Logo A')
    expect(screen.getAllByTestId('prompt-chep').length).toBeGreaterThan(0)
  })

  it('the grid title is stored in the grid block itself', () => {
    const { updateBlock } = dung({ source: ghiLuoi({ tieuDe: 'Kho ảnh' }) })
    const o = screen.getByTestId('prompt-luoi-tieu-de') as HTMLInputElement
    expect(o.value).toBe('Kho ảnh')
    fireEvent.change(o, { target: { value: 'Kho mới' } })
    fireEvent.blur(o)
    expect(updateBlock).toHaveBeenCalledWith(expect.objectContaining({ id: 'luoi' }), { props: { source: ghiLuoi({ tieuDe: 'Kho mới' }) } })
  })

  it('a page with no cards says so instead of showing an empty strip', () => {
    dung({ blocks: [{ id: 'luoi', type: 'promptluoi', props: { source: '' }, children: [] }] })
    expect(screen.getByTestId('prompt-luoi-trong')).toHaveTextContent('Chưa có thẻ prompt nào')
  })

  it('a grid block whose own source is broken shows the raw text and no title input', () => {
    dung({ source: '{hong' })
    expect(screen.getByTestId('prompt-luoi-hong')).toHaveTextContent('{hong')
    expect((screen.getByTestId('prompt-luoi-tieu-de') as HTMLElement).tagName).not.toBe('INPUT')
  })

  it('Tab and Shift+Tab stay inside the dialog (aria-modal promises it)', () => {
    dung()
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    const panel = screen.getByTestId('prompt-chitiet')
    const oDuoc = [...panel.querySelectorAll<HTMLElement>('button, input:not([hidden]), select, textarea')]
    const dau = oDuoc[0]
    const cuoi = oDuoc[oDuoc.length - 1]
    cuoi.focus()
    fireEvent.keyDown(cuoi, { key: 'Tab' })
    expect(document.activeElement).toBe(dau)
    fireEvent.keyDown(dau, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(cuoi)
  })

  it('closing the dialog gives focus back to the cell that opened it', () => {
    dung()
    const o = screen.getByTestId('prompt-o-a')
    o.focus()
    fireEvent.click(o)
    expect(document.activeElement).toBe(screen.getByTestId('prompt-chitiet'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(screen.getByTestId('prompt-o-a'))
  })

  it('a card tagged "*" gets its own tab instead of hijacking "Tất cả"', () => {
    dung({ blocks: [{ id: 'luoi', type: 'promptluoi', props: { source: '' }, children: [] }, ...CARDS, blockThe('s', the('Sao', { the: ['*'] }))] })
    const tabs = screen.getAllByRole('tab')
    expect(tabs[0]).toHaveTextContent('Tất cả 5')
    const sao = tabs.find((t) => t.textContent === '* 1')
    expect(sao).toBeDefined()
    fireEvent.click(sao as HTMLElement)
    expect(screen.getAllByTestId(/^prompt-o-/).map((o) => o.dataset.testid)).toEqual(['prompt-o-s'])
    fireEvent.click(tabs[0])
    expect(screen.getAllByTestId(/^prompt-o-/)).toHaveLength(5)
  })

  it('an upload that resolves after its card is gone reports it instead of clearing the error', async () => {
    let xong: (url: string) => void = () => {}
    const uploadFile = vi.fn().mockReturnValue(new Promise<string>((r) => { xong = r }))
    const { editor, updateBlock } = dung({ uploadFile })
    fireEvent.click(screen.getByTestId('prompt-o-a'))
    const file = new File([new Uint8Array([1])], 'x.png', { type: 'image/png' })
    fireEvent.paste(screen.getByTestId('prompt-chitiet-anh-hang'), {
      clipboardData: { getData: () => '', items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
    })
    // Removed between the paste and the upload's answer, before the grid re-scans.
    editor.getBlock = () => undefined
    await act(async () => { xong('/api/files/muon') })
    expect(updateBlock).not.toHaveBeenCalled()
    expect(screen.getByTestId('prompt-chitiet-loi-anh')).toHaveTextContent('Thẻ không còn trên trang')
  })
})
