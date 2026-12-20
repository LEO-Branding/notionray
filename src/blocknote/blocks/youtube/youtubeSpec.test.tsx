import { describe, expect, it, vi } from 'vitest'
import { CUSTOM_FENCE_LANGUAGES, schema } from '../../schema'
import { importMarkdownToBlocks } from '../../markdownImport'
import { exportBlocksToMarkdown } from '../../markdownExport'

const NGUON = JSON.stringify({ url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' })

describe('fence youtube / dubtrack', () => {
  // Pages written while dubbing was on keep their dubtrack block: the schema and
  // parser must not depend on the flag.
  it('cờ lồng tiếng tắt: schema vẫn có dubtrack và đọc được fence', () => {
    vi.stubEnv('VITE_NOTIONRAY_DUBBING', '')
    expect(CUSTOM_FENCE_LANGUAGES).toContain('dubtrack')
    expect(Object.keys(schema.blockSchema)).toContain('dubtrack')
    const blocks = importMarkdownToBlocks('```dubtrack\n{"videoId":"dQw4w9WgXcQ"}\n```\n')
    expect(blocks.map((b) => b.type)).toEqual(['dubtrack'])
  })

  it('có mặt trong CUSTOM_FENCE_LANGUAGES và schema', () => {
    expect(CUSTOM_FENCE_LANGUAGES).toContain('youtube')
    expect(CUSTOM_FENCE_LANGUAGES).toContain('dubtrack')
    expect(Object.keys(schema.blockSchema)).toEqual(expect.arrayContaining(['youtube', 'dubtrack']))
  })

  it('markdown fence → block → markdown giữ nguyên source (round-trip)', () => {
    const md = '```youtube\n' + NGUON + '\n```\n\n```dubtrack\n{"videoId":"dQw4w9WgXcQ"}\n```\n'
    const blocks = importMarkdownToBlocks(md)

    expect(blocks.map((b) => b.type)).toEqual(['youtube', 'dubtrack'])
    expect((blocks[0] as { props: { source: string } }).props.source).toBe(NGUON)

    const ra = exportBlocksToMarkdown(blocks)
    expect(ra).toContain('```youtube\n' + NGUON)
    expect(ra).toContain('```dubtrack\n{"videoId":"dQw4w9WgXcQ"}')
    // `toExternalHTML` phải xuất RA FENCE, không phải nhãn UI của render (worker định vị block bằng fence trong markdown, không phải chữ hiển thị).
    expect(ra).not.toMatch(/Lấy phụ đề|Lồng tiếng/)
  })
})
