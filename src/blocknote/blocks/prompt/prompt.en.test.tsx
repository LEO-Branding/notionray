import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptBlockConfig, PromptLuoiConfig } from '../../schema'
import PromptBlockUI from './PromptBlockUI'
import PromptLuoiUI from './PromptLuoiUI'
import { ghiPrompt, NHAN_LOAI, type PromptModel } from './promptModel'
import { ghiDichCuoi } from './guiToiChat'
import { tenNhom } from './nhomPrompt'
import type { PromptUploadFile } from './promptContext'
import { napNgonNgu } from '../../../i18n/dich'
import { CAC_VUNG_CONG_KHAI } from '../../../i18n/vungCongKhai'
import { dungNgonNgu } from '../../../test/ngonNgu'

const CHU_VIET = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const TEN_KHOA = /\beditor\.[a-zA-Z]/

const MAU: PromptModel = {
  tieuDe: 'Mountain view', loai: 'anh', prompt: 'A painting of mountains', anh: '/api/files/abc', anhMo: '', the: ['generate', '16:9'], nguon: '', moHinh: 'Nano Banana 3 Pro',
}

/** Chữ người dùng thấy hoặc đọc qua trình đọc màn hình, cả phần portal ra body. */
function chuHienRa(): string {
  const thuocTinh = [...document.body.querySelectorAll('[aria-label],[placeholder],[title]')].map(
    (el) => [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title')].join(' '),
  )
  return [document.body.textContent ?? '', ...thuocTinh].join('\n')
}

function dungThe(source: string, suaDuoc: boolean) {
  const props = {
    block: { id: 'b1', type: 'prompt', props: { source }, children: [], content: undefined },
    editor: { isEditable: suaDuoc, updateBlock: vi.fn() },
    uploadFile: vi.fn() as PromptUploadFile,
    contentRef: () => {},
  } as unknown as ReactCustomBlockRenderProps<PromptBlockConfig> & { uploadFile: PromptUploadFile | null }
  return render(<PromptBlockUI {...props} />)
}

function dungLuoi(suaDuoc: boolean) {
  const cards = [
    { id: 'a', type: 'prompt', props: { source: ghiPrompt({ ...MAU, tieuDe: '', the: ['batch-logo'] }) }, children: [] },
    { id: 'b', type: 'prompt', props: { source: ghiPrompt({ ...MAU, the: ['generate'] }) }, children: [] },
    { id: 'c', type: 'prompt', props: { source: ghiPrompt({ ...MAU, the: [], anh: '' }) }, children: [] },
  ]
  const blocks = [{ id: 'luoi', type: 'promptluoi', props: { source: '' }, children: [] }, ...cards]
  const editor = {
    isEditable: suaDuoc,
    document: blocks,
    onChange: vi.fn().mockReturnValue(() => {}),
    getBlock: (id: string) => blocks.find((b) => b.id === id),
    updateBlock: vi.fn(),
    removeBlocks: vi.fn(),
    insertBlocks: vi.fn().mockReturnValue([{ id: 'moi' }]),
  }
  const props = {
    block: blocks[0],
    editor,
    uploadFile: vi.fn(),
    contentRef: () => {},
  } as unknown as ReactCustomBlockRenderProps<PromptLuoiConfig> & { uploadFile: PromptUploadFile | null }
  return render(<PromptLuoiUI {...props} />)
}

describe('khối prompt — tiếng Anh, chỉ nạp các vùng của /p/', () => {
  beforeEach(async () => {
    localStorage.clear()
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    await napNgonNgu('en', CAC_VUNG_CONG_KHAI)
  })
  afterEach(async () => {
    cleanup()
    await dungNgonNgu('vi')
  })

  it('thẻ khi xem: không chữ Việt, không lộ tên khoá', () => {
    dungThe(ghiPrompt(MAU), false)
    const chu = chuHienRa()
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
    expect(screen.getByText('Image')).toBeInTheDocument()
    expect(screen.getByText('Made with Nano Banana 3 Pro')).toBeInTheDocument()
    expect(screen.getByTestId('prompt-chep')).toHaveTextContent('Copy')
    expect(screen.getByTestId('prompt-gui')).toHaveTextContent('Send to ChatGPT')
  })

  it('thẻ khi sửa: placeholder và nút bằng tiếng Anh', () => {
    dungThe(ghiPrompt({ ...MAU, tieuDe: '' }), true)
    const chu = chuHienRa()
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
    expect(screen.getByPlaceholderText('Prompt title')).toBeInTheDocument()
    expect(screen.getByText('Upload image…')).toBeInTheDocument()
  })

  it('thẻ có nguồn hỏng và thẻ chưa đặt tên', () => {
    dungThe('{hong', false)
    expect(chuHienRa()).not.toMatch(CHU_VIET)
    expect(screen.getByTestId('prompt-tieu-de')).toHaveTextContent('Untitled prompt')
  })

  it('lưới: tab nhóm hiện tên tiếng Anh, tên nhóm lạ giữ nguyên khoá', () => {
    dungLuoi(false)
    expect(screen.getByTestId('prompt-luoi-tab-*')).toHaveTextContent('All 3')
    expect(screen.getByTestId('prompt-luoi-tab-batch-logo')).toHaveTextContent('Logo 1')
    expect(screen.getByTestId('prompt-luoi-tab-generate')).toHaveTextContent('Free image generation 1')
    expect(screen.getByTestId('prompt-luoi-tab-khac')).toHaveTextContent('Other 1')
    const chu = chuHienRa()
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
  })

  it('lưới khi sửa: đếm thẻ số ít/nhiều, nút chuyển dạng và chi tiết', () => {
    dungLuoi(true)
    expect(screen.getByTestId('prompt-luoi-dem')).toHaveTextContent('3 cards')
    fireEvent.click(screen.getByTestId('prompt-luoi-bat'))
    expect(screen.getByTestId('prompt-luoi-bat')).toHaveTextContent('Card view')
    expect(screen.getByTestId('prompt-luoi-them')).toHaveTextContent('+ Add card')
    fireEvent.click(screen.getByTestId('prompt-o-b'))
    expect(screen.getByTestId('prompt-chitiet-dong')).toHaveTextContent('Close')
    expect(screen.getByTestId('prompt-chitiet-xoa')).toHaveTextContent('Delete card')
    const chu = chuHienRa()
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
  })

  it('hộp hướng dẫn dán (đích Gemini) bằng tiếng Anh, điền đủ tên đích', async () => {
    ghiDichCuoi(localStorage, 'gemini')
    dungThe(ghiPrompt(MAU), false)
    await act(async () => { fireEvent.click(screen.getByTestId('prompt-gui')) })
    const hop = screen.getByTestId('prompt-huong-dan')
    expect(hop).toHaveTextContent('Prompt copied')
    expect(hop).toHaveTextContent('Gemini will open in a new tab')
    expect(hop).toHaveTextContent('Open Gemini')
    const chu = chuHienRa()
    expect(chu).not.toMatch(CHU_VIET)
    expect(chu).not.toMatch(TEN_KHOA)
    expect(chu).not.toMatch(/\{[a-zA-Z]+\}/)
  })

  it('nhãn nạp dữ liệu cho script nhập prompt giữ nguyên tiếng Việt', () => {
    expect(tenNhom('generate')).toBe('Tạo ảnh tự do')
    expect(tenNhom('khac')).toBe('Khác')
    expect(NHAN_LOAI.anh).toBe('Image')
  })
})
