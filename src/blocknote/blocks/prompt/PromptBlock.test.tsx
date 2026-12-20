import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptBlockConfig } from '../../schema'
import { PromptBlock } from './PromptBlock'
import { setPromptUploadFile, type PromptUploadFile } from './promptContext'

// The lazy chunk is replaced by a probe that only reports which `uploadFile`
// it was handed: this test is about the bridge (Editor → promptContext →
// PromptBlock → PromptBlockUI), not about the card itself.
vi.mock('./PromptBlockUI', () => ({
  default: ({ uploadFile }: { uploadFile: PromptUploadFile | null }) => (
    <div data-testid="prompt-ui" data-upload={uploadFile === null ? 'none' : (uploadFile as unknown as { ten: string }).ten} />
  ),
}))

function props(): ReactCustomBlockRenderProps<PromptBlockConfig> {
  return {
    block: { id: 'b1', type: 'prompt', props: { source: '' }, children: [], content: undefined },
    editor: { isEditable: true },
    contentRef: () => {},
  } as unknown as ReactCustomBlockRenderProps<PromptBlockConfig>
}

function ham(ten: string): PromptUploadFile {
  return Object.assign(async () => '/api/files/x', { ten })
}

describe('PromptBlock — uploadFile bridge', () => {
  afterEach(() => setPromptUploadFile(null))

  it('hands the function registered in promptContext to the UI, and follows later changes', async () => {
    setPromptUploadFile(ham('a'))
    render(<PromptBlock {...props()} />)
    expect(await screen.findByTestId('prompt-ui')).toHaveAttribute('data-upload', 'a')

    // Editor re-registers (new page mounted, or the sync key changed).
    act(() => setPromptUploadFile(ham('b')))
    expect(screen.getByTestId('prompt-ui')).toHaveAttribute('data-upload', 'b')

    // Editor unmounted: the card must not keep an upload path into a dead page.
    act(() => setPromptUploadFile(null))
    expect(screen.getByTestId('prompt-ui')).toHaveAttribute('data-upload', 'none')
  })

  it('renders with no upload context at all (public page, version preview)', async () => {
    render(<PromptBlock {...props()} />)
    expect(await screen.findByTestId('prompt-ui')).toHaveAttribute('data-upload', 'none')
  })
})
