import { t } from '../../i18n/dich'
import { parseCellRef, parseRange } from './cellRef'
import { FormulaSyntaxError, tokenize, type Token } from './tokenizer'
import type { CellAddress, CellRange } from './types'

export type BinaryOp = '+' | '-' | '*' | '/' | '^' | '=' | '<>' | '<' | '>' | '<=' | '>='

export type FormulaNode =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'ref'; addr: CellAddress }
  | { kind: 'range'; range: CellRange }
  | { kind: 'unary'; op: '-'; operand: FormulaNode }
  | { kind: 'binary'; op: BinaryOp; left: FormulaNode; right: FormulaNode }
  | { kind: 'call'; name: string; args: FormulaNode[] }

const COMPARE_OPS = ['=', '<>', '<', '>', '<=', '>=']

/**
 * Parser đệ quy xuống, một tầng hàm cho mỗi bậc ưu tiên. Viết tay thay vì kéo
 * thư viện vào: công thức chỉ cần một ngữ pháp nhỏ.
 */
export function parseFormula(source: string): FormulaNode {
  const tokens = tokenize(source)
  let pos = 0

  function peek(): Token | undefined {
    return tokens[pos]
  }

  function eat(): Token {
    const token = tokens[pos]
    if (token === undefined) throw new FormulaSyntaxError(t('editor.congThuc.ketThucGiuaChung'))
    pos += 1
    return token
  }

  function parseComparison(): FormulaNode {
    let left = parseAdditive()
    for (;;) {
      const token = peek()
      if (token === undefined || token.kind !== 'op' || !COMPARE_OPS.includes(token.text)) return left
      pos += 1
      left = { kind: 'binary', op: token.text as BinaryOp, left, right: parseAdditive() }
    }
  }

  function parseAdditive(): FormulaNode {
    let left = parseMultiplicative()
    for (;;) {
      const token = peek()
      if (token === undefined || token.kind !== 'op' || (token.text !== '+' && token.text !== '-')) {
        return left
      }
      pos += 1
      left = { kind: 'binary', op: token.text, left, right: parseMultiplicative() }
    }
  }

  function parseMultiplicative(): FormulaNode {
    let left = parsePower()
    for (;;) {
      const token = peek()
      if (token === undefined || token.kind !== 'op' || (token.text !== '*' && token.text !== '/')) {
        return left
      }
      pos += 1
      left = { kind: 'binary', op: token.text, left, right: parsePower() }
    }
  }

  function parsePower(): FormulaNode {
    const base = parseUnary()
    const token = peek()
    if (token !== undefined && token.kind === 'op' && token.text === '^') {
      pos += 1
      // Kết hợp PHẢI: 2^3^2 là 2^(3^2), giống Excel.
      return { kind: 'binary', op: '^', left: base, right: parsePower() }
    }
    return base
  }

  function parseUnary(): FormulaNode {
    const token = peek()
    if (token !== undefined && token.kind === 'op' && token.text === '-') {
      pos += 1
      return { kind: 'unary', op: '-', operand: parseUnary() }
    }
    if (token !== undefined && token.kind === 'op' && token.text === '+') {
      pos += 1
      return parseUnary()
    }
    return parseAtom()
  }

  function parseAtom(): FormulaNode {
    const token = eat()

    if (token.kind === 'number') return { kind: 'number', value: token.value }
    if (token.kind === 'string') return { kind: 'string', value: token.value }

    if (token.kind === 'ref') {
      const addr = parseCellRef(token.text)
      if (addr === null) throw new FormulaSyntaxError(t('editor.congThuc.diaChiSai', { token: token.text }))
      return { kind: 'ref', addr }
    }

    if (token.kind === 'range') {
      const range = parseRange(token.text)
      if (range === null) throw new FormulaSyntaxError(t('editor.congThuc.daiOSai', { token: token.text }))
      return { kind: 'range', range }
    }

    if (token.kind === 'lparen') {
      const inner = parseComparison()
      const closing = eat()
      if (closing.kind !== 'rparen') throw new FormulaSyntaxError(t('editor.congThuc.thieuNgoacDong'))
      return inner
    }

    if (token.kind === 'ident') {
      const open = eat()
      if (open.kind !== 'lparen') throw new FormulaSyntaxError(t('editor.congThuc.sauHamPhaiNgoacMo', { token: token.text }))
      const args: FormulaNode[] = []
      if (peek()?.kind === 'rparen') {
        pos += 1
        return { kind: 'call', name: token.text, args }
      }
      for (;;) {
        args.push(parseComparison())
        const next = eat()
        if (next.kind === 'rparen') return { kind: 'call', name: token.text, args }
        if (next.kind !== 'semi') {
          throw new FormulaSyntaxError(t('editor.congThuc.thamSoPhaiChamPhay'))
        }
      }
    }

    throw new FormulaSyntaxError(t('editor.congThuc.khongHieuThanhPhan'))
  }

  const ast = parseComparison()
  if (pos !== tokens.length) throw new FormulaSyntaxError(t('editor.congThuc.thuaCuoi'))
  return ast
}
