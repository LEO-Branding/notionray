import { describe, expect, it } from 'vitest'
import { layTuDien, viDictionary } from './dictionary'

describe('layTuDien', () => {
  it('en → từ điển tiếng Anh của BlockNote', () => {
    expect(layTuDien('en').slash_menu.heading.title).toBe('Heading 1')
  })
  it('vi → đúng viDictionary', () => {
    expect(layTuDien('vi')).toEqual(viDictionary)
  })
  it('cả hai có multi_column (thiếu là mở slash menu sập editor)', () => {
    expect(layTuDien('en').multi_column).toBeDefined()
    expect(layTuDien('vi').multi_column).toBeDefined()
  })
})
