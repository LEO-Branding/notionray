import { describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import BangNghe from './BangNghe'
import { baoDoanDangPhat } from './youtubeBus'
import type { DoanPhuDe } from './timDuLieu'

const DOAN: DoanPhuDe[] = [
  { batDauMs: 0, ketThucMs: 1000, goc: 'zero', viet: 'không' },
  { batDauMs: 1000, ketThucMs: 2000, goc: 'one', viet: 'một' },
  { batDauMs: 2000, ketThucMs: 3000, goc: 'two', viet: 'hai' },
]

const chu = (id: string) => screen.getByTestId(id).textContent

describe('BangNghe', () => {
  it('hien dong hien tai, goc va dong ke', () => {
    render(<BangNghe doan={DOAN} tenGiong="alloy" dangChay={false} />)
    act(() => baoDoanDangPhat(1))
    expect(chu('youtube-nghe-viet')).toBe('một')
    expect(chu('youtube-nghe-goc')).toBe('one')
    expect(chu('youtube-nghe-ke')).toBe('hai')
  })

  it('dong cuoi khong co dong ke', () => {
    render(<BangNghe doan={DOAN} tenGiong="alloy" dangChay={false} />)
    act(() => baoDoanDangPhat(2))
    expect(chu('youtube-nghe-viet')).toBe('hai')
    expect(chu('youtube-nghe-ke')).toBe('')
  })

  it('null hoac ngoai bang thi ba dong rong', () => {
    render(<BangNghe doan={DOAN} tenGiong="alloy" dangChay={false} />)
    const rong = () => ['viet', 'goc', 'ke'].forEach((k) => expect(chu(`youtube-nghe-${k}`)).toBe(''))
    rong()
    act(() => baoDoanDangPhat(1))
    act(() => baoDoanDangPhat(null))
    rong()
    act(() => baoDoanDangPhat(9))
    rong()
  })

  it('giong va eq', () => {
    const { rerender } = render(<BangNghe doan={DOAN} tenGiong="Nhỏ Ngọt Ngào" dangChay />)
    const giong = screen.getByTestId('youtube-nghe-giong')
    expect(giong.textContent).toContain('Nhỏ Ngọt Ngào')
    const eq = giong.querySelector('.youtube-eq')
    expect(eq?.getAttribute('data-chay')).toBe('true')
    expect(eq?.getAttribute('aria-hidden')).toBe('true')
    rerender(<BangNghe doan={DOAN} tenGiong="Nhỏ Ngọt Ngào" dangChay={false} />)
    expect(giong.querySelector('.youtube-eq')?.hasAttribute('data-chay')).toBe(false)
  })
})
