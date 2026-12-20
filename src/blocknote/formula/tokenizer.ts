import { t } from '../../i18n/dich'

/** Lỗi cú pháp — mọi đường đi tới mã `#CT` đều qua class này. */
export class FormulaSyntaxError extends Error {}

export type Token =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'ref'; text: string }
  | { kind: 'range'; text: string }
  | { kind: 'ident'; text: string }
  | { kind: 'op'; text: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'semi' }

const TWO_CHAR_OPS = ['<=', '>=', '<>']
const ONE_CHAR_OPS = ['+', '-', '*', '/', '^', '=', '<', '>']
const REF_HEAD = /^([A-Za-z]+[1-9][0-9]*)/
const IDENT_HEAD = /^([A-Za-z]+)/
const NUMBER_HEAD = /^(\d+(\.\d+)?)/

/**
 * Tách công thức (KHÔNG gồm dấu `=` đầu) thành token.
 *
 * Chỗ tinh tế duy nhất: `B2:B3` phải ra MỘT token `range` chứ không phải
 * `ref` `:` `ref`. Gộp ngay ở tokenizer khiến parser không bao giờ phải nghĩ
 * về dấu hai chấm, và cũng khiến `A1:` (dải cụt) là lỗi cú pháp thay vì im
 * lặng thành một tham chiếu đơn.
 */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let rest = source

  while (rest.length > 0) {
    if (rest[0] === ' ' || rest[0] === '\t') {
      rest = rest.slice(1)
      continue
    }

    if (rest[0] === '(') {
      tokens.push({ kind: 'lparen' })
      rest = rest.slice(1)
      continue
    }
    if (rest[0] === ')') {
      tokens.push({ kind: 'rparen' })
      rest = rest.slice(1)
      continue
    }
    if (rest[0] === ';') {
      tokens.push({ kind: 'semi' })
      rest = rest.slice(1)
      continue
    }

    if (rest[0] === '"') {
      const end = rest.indexOf('"', 1)
      if (end < 0) throw new FormulaSyntaxError(t('editor.congThuc.chuoiChuaDong'))
      tokens.push({ kind: 'string', value: rest.slice(1, end) })
      rest = rest.slice(end + 1)
      continue
    }

    const twoChar = rest.slice(0, 2)
    if (TWO_CHAR_OPS.includes(twoChar)) {
      tokens.push({ kind: 'op', text: twoChar })
      rest = rest.slice(2)
      continue
    }
    if (ONE_CHAR_OPS.includes(rest[0])) {
      tokens.push({ kind: 'op', text: rest[0] })
      rest = rest.slice(1)
      continue
    }

    const numberMatch = NUMBER_HEAD.exec(rest)
    if (numberMatch !== null) {
      tokens.push({ kind: 'number', value: Number(numberMatch[1]) })
      rest = rest.slice(numberMatch[1].length)
      continue
    }

    const refMatch = REF_HEAD.exec(rest)
    if (refMatch !== null) {
      const head = refMatch[1]
      const afterHead = rest.slice(head.length)
      if (afterHead.startsWith(':')) {
        const tailMatch = REF_HEAD.exec(afterHead.slice(1))
        if (tailMatch === null) throw new FormulaSyntaxError(t('editor.congThuc.daiThieuVeSau'))
        tokens.push({ kind: 'range', text: `${head}:${tailMatch[1]}` })
        rest = afterHead.slice(1 + tailMatch[1].length)
        continue
      }
      tokens.push({ kind: 'ref', text: head })
      rest = afterHead
      continue
    }

    const identMatch = IDENT_HEAD.exec(rest)
    if (identMatch !== null) {
      tokens.push({ kind: 'ident', text: identMatch[1].toUpperCase() })
      rest = rest.slice(identMatch[1].length)
      continue
    }

    throw new FormulaSyntaxError(t('editor.congThuc.kyTuLa', { kyTu: rest[0] }))
  }

  return tokens
}
