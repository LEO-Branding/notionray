import { describe, expect, it, vi } from 'vitest'
import { quetThe, taoBoQuet, type BlockNhu } from './quetThe'
import { ghiPrompt, type PromptModel } from './promptModel'

function the(tieuDe: string, p: Partial<PromptModel> = {}): PromptModel {
  return { tieuDe, loai: 'anh', prompt: '', anh: '', anhMo: '', the: [], nguon: '', moHinh: '', ...p }
}

function block(id: string, m: PromptModel): BlockNhu {
  return { id, type: 'prompt', props: { source: ghiPrompt(m) } }
}

describe('quetThe', () => {
  it('collects prompt blocks in document order, ignoring other block types', () => {
    const ds = quetThe([
      { id: 'h', type: 'heading', props: {} },
      block('a', the('A')),
      { id: 'p', type: 'paragraph', props: {} },
      block('b', the('B')),
    ])
    expect(ds.map((t) => [t.id, t.model.tieuDe])).toEqual([['a', 'A'], ['b', 'B']])
  })

  it('finds cards nested in children (column layout, list item)', () => {
    const ds = quetThe([
      { id: 'col', type: 'columnList', props: {}, children: [{ id: 'c1', type: 'column', props: {}, children: [block('a', the('A'))] }] },
    ])
    expect(ds.map((t) => t.id)).toEqual(['a'])
  })

  it('skips a card whose source does not parse — its own block still shows the rescue view', () => {
    expect(quetThe([{ id: 'x', type: 'prompt', props: { source: '{hong' } }])).toEqual([])
  })

  it('a block just inserted (source "") is not a card yet', () => {
    expect(quetThe([{ id: 'x', type: 'prompt', props: { source: '' } }])).toEqual([])
  })

  it('a prompt block without an id cannot be committed to, so it is skipped', () => {
    expect(quetThe([{ type: 'prompt', props: { source: ghiPrompt(the('A')) } }])).toEqual([])
  })

  it('the cached scanner hands back the SAME model object for an unchanged card, without parsing it again', () => {
    const quet = taoBoQuet()
    const a = block('a', the('A'))
    const b = block('b', the('B'))
    const lan1 = quet([a, b])
    const parse = vi.spyOn(JSON, 'parse')
    try {
      const lan2 = quet([a, { ...b, props: { source: ghiPrompt(the('B2')) } }])
      expect(lan2[0].model).toBe(lan1[0].model)
      expect(lan2[1].model.tieuDe).toBe('B2')
      expect(parse).toHaveBeenCalledTimes(1)
    } finally {
      parse.mockRestore()
    }
  })

  it('the cached scanner forgets cards that left the document', () => {
    const quet = taoBoQuet()
    const a = block('a', the('A'))
    const lan1 = quet([a])
    quet([])
    expect(quet([a])[0].model).not.toBe(lan1[0].model)
  })
})
