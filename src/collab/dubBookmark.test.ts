import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  capNhatTieuDeBookmark,
  coBookmark,
  listBookmark,
  observeBookmark,
  themBookmark,
  xoaBookmark,
} from './dubBookmark'

const A = 'aaaaaaaaaaa'
const B = 'bbbbbbbbbbb'
const C = 'ccccccccccc'

describe('dubBookmark', () => {
  it('them va liet ke moi nhat truoc', () => {
    const doc = new Y.Doc()
    // Y.Map iterates in insertion order: insert the oldest first so the sort is what reorders.
    themBookmark(doc, { videoId: A, tieuDe: 'A', taoLuc: 1 })
    themBookmark(doc, { videoId: B, tieuDe: 'B', taoLuc: 2 })
    expect(listBookmark(doc).map((b) => b.videoId)).toEqual([B, A])
  })

  it('taoLuc bang nhau xep theo videoId', () => {
    const doc = new Y.Doc()
    themBookmark(doc, { videoId: B, tieuDe: '', taoLuc: 1 })
    themBookmark(doc, { videoId: A, tieuDe: '', taoLuc: 1 })
    expect(listBookmark(doc).map((b) => b.videoId)).toEqual([A, B])
  })

  it('them lai giu taoLuc va tieu de', () => {
    const doc = new Y.Doc()
    themBookmark(doc, { videoId: A, tieuDe: 'Tên', taoLuc: 1 })
    themBookmark(doc, { videoId: A, tieuDe: '', taoLuc: 5 })
    let l = listBookmark(doc)
    expect(l).toHaveLength(1)
    expect(l[0].taoLuc).toBe(1)
    expect(l[0].tieuDe).toBe('Tên')
    themBookmark(doc, { videoId: A, tieuDe: 'Mới', taoLuc: 9 })
    l = listBookmark(doc)
    expect(l).toHaveLength(1)
    expect(l[0].tieuDe).toBe('Mới')
    expect(l[0].taoLuc).toBe(1)
  })

  it('capNhatTieuDe khong tao lai', () => {
    const doc = new Y.Doc()
    capNhatTieuDeBookmark(doc, A, { tieuDe: 'X', kenh: 'K' })
    expect(listBookmark(doc)).toEqual([])
    themBookmark(doc, { videoId: A, tieuDe: '', taoLuc: 1 })
    capNhatTieuDeBookmark(doc, A, { tieuDe: 'X', kenh: 'K' })
    expect(listBookmark(doc)[0]).toMatchObject({ tieuDe: 'X', kenh: 'K', taoLuc: 1 })
    capNhatTieuDeBookmark(doc, A, { tieuDe: '', kenh: 'Z' })
    expect(listBookmark(doc)[0]).toMatchObject({ tieuDe: 'X', kenh: 'K' })
  })

  it('xoa', () => {
    const doc = new Y.Doc()
    themBookmark(doc, { videoId: A, tieuDe: 'A', taoLuc: 1 })
    expect(coBookmark(doc, A)).toBe(true)
    xoaBookmark(doc, A)
    expect(coBookmark(doc, A)).toBe(false)
    expect(listBookmark(doc)).toEqual([])
  })

  it('chuan hoa bo muc hong', () => {
    const doc = new Y.Doc()
    const map = doc.getMap('dubBookmark')
    map.set(A, { videoId: B, tieuDe: 'khoa lech', taoLuc: 1 })
    map.set('short', { videoId: 'short', tieuDe: 'ngan', taoLuc: 1 })
    map.set(B, { videoId: B, tieuDe: 'x', taoLuc: 'x' })
    map.set(C, 'chuoi')
    map.set('ddddddddddd', null)
    expect(listBookmark(doc)).toEqual([])
    expect(coBookmark(doc, A)).toBe(false)
    map.set('eeeeeeeeeee', { videoId: 'eeeeeeeeeee', tieuDe: 't'.repeat(400), kenh: 'k'.repeat(300), taoLuc: 1 })
    const [b] = listBookmark(doc)
    expect(b.tieuDe).toHaveLength(300)
    expect(b.kenh).toHaveLength(200)
  })

  it('cat do dai khi ghi', () => {
    const doc = new Y.Doc()
    themBookmark(doc, { videoId: A, tieuDe: 't'.repeat(400), kenh: 'k'.repeat(300), taoLuc: 1 })
    const raw = doc.getMap('dubBookmark').get(A) as { tieuDe: string; kenh: string }
    expect(raw.tieuDe).toHaveLength(300)
    expect(raw.kenh).toHaveLength(200)
  })

  it('observeBookmark ban khi doi, huy dang ky ngung ban', () => {
    const doc = new Y.Doc()
    let n = 0
    const off = observeBookmark(doc, () => {
      n += 1
    })
    themBookmark(doc, { videoId: A, tieuDe: 'A', taoLuc: 1 })
    expect(n).toBe(1)
    off()
    xoaBookmark(doc, A)
    expect(n).toBe(1)
  })

  it('dong bo hai doc LWW', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()
    const sync = () => {
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
    }
    themBookmark(a, { videoId: A, tieuDe: 'A', taoLuc: 1 })
    sync()
    xoaBookmark(b, A)
    sync()
    expect(listBookmark(a)).toEqual([])
    expect(listBookmark(b)).toEqual([])
    themBookmark(a, { videoId: B, tieuDe: 'B', taoLuc: 2 })
    themBookmark(b, { videoId: C, tieuDe: 'C', taoLuc: 3 })
    sync()
    expect(listBookmark(a).map((x) => x.videoId).sort()).toEqual([B, C])
    expect(listBookmark(b).map((x) => x.videoId).sort()).toEqual([B, C])
  })

  it('import chi yjs', () => {
    const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'dubBookmark.ts'), 'utf8')
    const specs = [...src.matchAll(/^\s*import\s[^'"]*?(?:from\s*)?'([^']+)'/gm)].map((m) => m[1])
    expect(specs.length).toBeGreaterThan(0)
    expect(specs.every((s) => s === 'yjs')).toBe(true)
  })
})
