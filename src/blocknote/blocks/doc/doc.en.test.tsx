import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import { Callout } from './Callout'
import { DocHero } from './DocHero'
import { DocTag } from './DocTag'
import { TONES } from './calloutModel'
import { serializeHero } from './docHeroModel'
import type { CalloutConfig, DocHeroConfig, DocTagConfig } from '../../schema'
import { dungNgonNgu } from '../../../test/ngonNgu'

const CHU_VIET = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const TEN_KHOA = /\beditor\.[a-zA-Z]/

/** Chữ người dùng thấy hoặc đọc qua trình đọc màn hình. */
function chuHienRa(): string {
  const thuocTinh = [...document.body.querySelectorAll('[aria-label],[placeholder]')].map(
    (el) => [el.getAttribute('aria-label'), el.getAttribute('placeholder')].join(' '),
  )
  return [document.body.textContent ?? '', ...thuocTinh].join('\n')
}

function khongLo() {
  const chu = chuHienRa()
  expect(chu).not.toMatch(CHU_VIET)
  expect(chu).not.toMatch(TEN_KHOA)
}

afterEach(async () => {
  cleanup()
  await dungNgonNgu('vi')
})

describe('block tài liệu ở giao diện tiếng Anh', () => {
  it('Callout: ba nút sắc thái bằng tiếng Anh', async () => {
    await dungNgonNgu('en')
    const props = {
      block: { id: 'c1', props: { tone: 'warn' } },
      editor: { updateBlock: vi.fn(), isEditable: true },
      contentRef: vi.fn(),
    } as unknown as ReactCustomBlockRenderProps<CalloutConfig>
    render(<Callout {...props} />)
    expect(screen.getByRole('radio', { name: 'Info' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Result' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Note' })).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Callout tone' })).toBeInTheDocument()
    khongLo()
  })

  it('TONES giữ id và thứ tự, nhãn đổi theo ngôn ngữ lúc đọc', async () => {
    expect(TONES.map((x) => x.id)).toEqual(['info', 'ok', 'warn'])
    await dungNgonNgu('en')
    expect(TONES.map((x) => x.nhan)).toEqual(['Info', 'Result', 'Note'])
  })

  it('DocHero: ô mô tả, badge và nút thêm bằng tiếng Anh; badge mới theo ngôn ngữ lúc chèn', async () => {
    await dungNgonNgu('en')
    const updateBlock = vi.fn()
    const props = {
      block: { id: 'h1', props: { data: serializeHero({ description: '', badges: ['a'] }) } },
      editor: { updateBlock, isEditable: true },
    } as unknown as ReactCustomBlockRenderProps<DocHeroConfig>
    render(<DocHero {...props} />)
    expect(screen.getByLabelText('Document intro description')).toBeInTheDocument()
    expect(screen.getByLabelText('Label 1 text')).toBeInTheDocument()
    expect(screen.getByLabelText('Remove label 1')).toBeInTheDocument()
    khongLo()
    await userEvent.setup().click(screen.getByTestId('doc-hero-add-badge'))
    const [, patch] = updateBlock.mock.calls[0]
    expect(JSON.parse(patch.props.data as string).badges).toEqual(['a', 'New label'])
  })

  it('DocTag: aria-label và placeholder bằng tiếng Anh', async () => {
    await dungNgonNgu('en')
    const props = {
      block: { id: 't1', props: { text: '' } },
      editor: { updateBlock: vi.fn(), isEditable: true },
    } as unknown as ReactCustomBlockRenderProps<DocTagConfig>
    render(<DocTag {...props} />)
    expect(screen.getByLabelText('Section label text')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Section name…')).toBeInTheDocument()
    khongLo()
  })
})
