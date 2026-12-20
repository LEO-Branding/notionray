import { BlockNoteEditor } from '@blocknote/core'
import { yXmlFragmentToBlocks, blocksToYXmlFragment } from '@blocknote/core/yjs'
import type * as Y from 'yjs'
import { schema } from '../blocknote/schema'
import type { Block } from '../models/types'
import { demKhoiDeQuy, demKhoiTrongFragment } from '../lichSuPhienBan/demKhoi'

let conversionEditor: ReturnType<typeof createEditor> | null = null

function createEditor() {
  // Editor headless chỉ để mang schema cho các hàm convert — không mount.
  return BlockNoteEditor.create({ schema })
}

// Singleton MODULE-LEVEL (ngoài React) — an toàn kể cả trong StrictMode vì
// không có side-effect nào gắn vào render body của component nào cả.
export function getConversionEditor() {
  if (conversionEditor === null) conversionEditor = createEditor()
  return conversionEditor
}

export function fragmentToBlocks(fragment: Y.XmlFragment): Block[] {
  return yXmlFragmentToBlocks(getConversionEditor(), fragment) as Block[]
}

/**
 * Số khối của `fragment` mà bản app hiện tại không dựng được. y-prosemirror
 * XOÁ chúng khỏi chính `fragment` trong lúc convert (không log) — nên phải
 * đếm thô TRƯỚC, convert, rồi trừ; gọi xong thì `fragment` đã bị cắt bớt
 * thật. Hiệu âm là điều không thể (convert chỉ rớt, không thêm) — kẹp về 0
 * để một lệch đếm không khoá nhầm Khôi phục của người dùng.
 */
export function soKhoiBiRot(fragment: Y.XmlFragment): number {
  const truoc = demKhoiTrongFragment(fragment)
  const sau = demKhoiDeQuy(fragmentToBlocks(fragment))
  return Math.max(0, truoc - sau)
}

export function blocksIntoFragment(blocks: Block[], fragment: Y.XmlFragment): void {
  blocksToYXmlFragment(getConversionEditor(), blocks as never, fragment)
}
