import { describe, expect, it } from 'vitest'
import { CUSTOM_FENCE_LANGUAGES, schema } from '../../schema'
import { importMarkdownToBlocks } from '../../markdownImport'
import { exportBlocksToMarkdown } from '../../markdownExport'
import { ghiPrompt } from './promptModel'

const NGUON = ghiPrompt({
  tieuDe: 'Phong cảnh', loai: 'anh', prompt: 'Bức tranh núi non', anh: '/api/files/abc', anhMo: '', the: ['generate'], nguon: 'leo-studio/generate-001', moHinh: '',
})

describe('fence prompt', () => {
  it('is a custom fence language and a schema block', () => {
    expect(CUSTOM_FENCE_LANGUAGES).toContain('prompt')
    expect(Object.keys(schema.blockSchema)).toContain('prompt')
  })

  it('markdown fence → block → markdown keeps the source byte-identical', () => {
    const md = '```prompt\n' + NGUON + '\n```\n'
    const blocks = importMarkdownToBlocks(md)
    expect(blocks.map((b) => b.type)).toEqual(['prompt'])
    expect((blocks[0] as { props: { source: string } }).props.source).toBe(NGUON)
    const ra = exportBlocksToMarkdown(blocks)
    expect(ra).toContain('```prompt\n' + NGUON)
    // toExternalHTML must emit the fence, never the UI labels.
    expect(ra).not.toMatch(/Chép|Gửi tới/)
  })
})
