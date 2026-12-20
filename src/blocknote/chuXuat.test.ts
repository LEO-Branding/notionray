import { readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { KY_TU_VIET } from '../test/khangDinhEn'
import { TIEU_DE_BANG_PHU_DE_XUAT } from './chuXuat'

describe('TIEU_DE_BANG_PHU_DE_XUAT', () => {
  it('giữ nguyên byte tiêu đề bảng phụ đề mà worker ghi', () => {
    expect([...TIEU_DE_BANG_PHU_DE_XUAT]).toEqual(['Thời gian', 'Gốc', 'Tiếng Việt'])
  })

  it('timDuLieu.ts không còn literal tiếng Việt', () => {
    const nguon = readFileSync(path.join(__dirname, 'blocks/youtube/timDuLieu.ts'), 'utf8')
    const sf = ts.createSourceFile('timDuLieu.ts', nguon, ts.ScriptTarget.Latest, true)
    const literal: string[] = []
    const duyet = (n: ts.Node): void => {
      if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) literal.push(n.text)
      ts.forEachChild(n, duyet)
    }
    duyet(sf)
    expect(literal.filter((l) => KY_TU_VIET.test(l))).toEqual([])
  })
})
