import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { t } from '../../i18n/dich'
import Tip from '../Tip'
import { normalizeForSearch } from '../../utils/searchPages'
import type { NodeDoThi } from './duLieuDoThi'
import { IconTim } from './iconDoThi'
import { useManHinhNho } from './manHinhNho'

const TOI_DA = 8

interface TimTrangDoThiProps {
  nodes: readonly NodeDoThi[]
  onChon: (id: string) => void
  /** Reports whether the result list is open so the parent's Esc layer can consume Esc. */
  datMo: (mo: boolean) => void
  /** Registers the closer the parent's Esc layer calls, so consuming Esc always closes something. */
  datDong: (dong: (() => void) | null) => void
}

const laONhapLieu = (el: Element | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

export default function TimTrangDoThi({ nodes, onChon, datMo, datDong }: TimTrangDoThiProps) {
  const id = useId()
  const refNhap = useRef<HTMLInputElement>(null)
  const refNut = useRef<HTMLButtonElement>(null)
  const [q, setQ] = useState('')
  const [dongTay, setDongTay] = useState(false)
  const [viTri, setViTri] = useState(0)
  const nho = useManHinhNho()
  const [thu, setThu] = useState(nho)
  const [canFocus, setCanFocus] = useState(false)
  // Re-pick the form during render when the breakpoint is crossed (resize, rotation):
  // a desktop box left open on a phone would cover the toolbar and report itself open.
  const [nhoTruoc, setNhoTruoc] = useState(nho)
  if (nhoTruoc !== nho) {
    setNhoTruoc(nho)
    setThu(nho)
    setDongTay(true)
  }

  const chuanHoa = useMemo(() => nodes.map((n) => ({ n, k: normalizeForSearch(n.ten) })), [nodes])
  const khoa = normalizeForSearch(q.trim())
  const ketQua = useMemo(
    () => (khoa === '' ? [] : chuanHoa.filter((x) => x.k.includes(khoa)).slice(0, TOI_DA).map((x) => x.n)),
    [chuanHoa, khoa],
  )
  const mo = ketQua.length > 0 && !dongTay
  const khongThay = khoa !== '' && ketQua.length === 0 && !dongTay
  // On a phone the expanded box covers the toolbar, so it is an Esc layer of its own.
  const lopMo = mo || khongThay || (!thu && nho)
  const viTriHopLe = Math.min(viTri, Math.max(ketQua.length - 1, 0))

  const refDatMo = useRef(datMo)
  refDatMo.current = datMo
  useEffect(() => {
    refDatMo.current(lopMo)
  }, [lopMo])

  const dong = () => {
    setDongTay(true)
    if (nho) {
      setThu(true)
      setCanFocus(true)
    }
  }
  const refDong = useRef(dong)
  refDong.current = dong
  const refDatDong = useRef(datDong)
  refDatDong.current = datDong
  useEffect(() => {
    refDatDong.current(() => refDong.current())
    return () => refDatDong.current(null)
  }, [])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || laONhapLieu(document.activeElement)) return
      e.preventDefault()
      setThu(false)
      setCanFocus(true)
    }
    document.addEventListener('keydown', f)
    return () => document.removeEventListener('keydown', f)
  }, [])

  // The phone button and the box swap places, so focus waits until the target exists.
  useEffect(() => {
    if (!canFocus) return
    ;(thu ? refNut : refNhap).current?.focus()
    setCanFocus(false)
  }, [canFocus, thu])

  const chon = (n: NodeDoThi) => {
    onChon(n.id)
    setQ('')
    setDongTay(false)
    setViTri(0)
    // On a phone the open box covers the toolbar (and its close button), so fold it away.
    if (nho) setThu(true)
  }

  if (thu) {
    return (
      <div className="do-thi-kinh do-thi-tim do-thi-tim-thu">
        <Tip label={t('khung.doThi.tim.tim')}>
          <button
            ref={refNut}
            type="button"
            className="do-thi-zoom-nut"
            aria-label={t('khung.doThi.tim.tim')}
            onClick={() => { setThu(false); setCanFocus(true) }}
          >
            <IconTim />
          </button>
        </Tip>
      </div>
    )
  }

  const idDs = `${id}-ds`
  return (
    <div className="do-thi-kinh do-thi-tim">
      <span className="do-thi-tim-icon"><IconTim /></span>
      <input
        ref={refNhap}
        className="do-thi-tim-nhap"
        type="text"
        role="combobox"
        aria-label={t('khung.doThi.tim.tim')}
        aria-expanded={mo}
        aria-controls={idDs}
        aria-autocomplete="list"
        aria-activedescendant={mo ? `${id}-o${viTriHopLe}` : undefined}
        placeholder={t('khung.doThi.tim.placeholder')}
        autoComplete="off"
        spellCheck={false}
        value={q}
        onChange={(e) => { setQ(e.target.value); setDongTay(false); setViTri(0) }}
        // Blur closes the list so "search open" never outlives focus and traps Esc.
        onBlur={() => {
          setDongTay(true)
          if (nho) setThu(true)
        }}
        onFocus={() => setDongTay(false)}
        onKeyDown={(e) => {
          // A Vietnamese IME commits its syllable with Enter and picks candidates with arrows.
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            dong()
            return
          }
          if (ketQua.length === 0) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setDongTay(false)
            const buoc = e.key === 'ArrowDown' ? 1 : -1
            setViTri((viTriHopLe + buoc + ketQua.length) % ketQua.length)
          } else if (e.key === 'Enter' && mo) {
            e.preventDefault()
            chon(ketQua[viTriHopLe])
          }
        }}
      />
      {q === '' && <kbd className="do-thi-tim-phim" aria-hidden="true">/</kbd>}
      <ul id={idDs} role="listbox" aria-label={t('khung.doThi.tim.ketQua')} className="do-thi-tim-ds" hidden={!mo}>
        {mo && ketQua.map((n, i) => (
          <li
            key={n.id}
            id={`${id}-o${i}`}
            role="option"
            aria-selected={i === viTriHopLe}
            className="do-thi-tim-muc"
            // Keeps focus in the input so blur does not close the list before the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => chon(n)}
          >
            {n.ten}
          </li>
        ))}
      </ul>
      {/* Always mounted so the message is announced; it only takes the panel look while shown. */}
      <p role="status" className={khongThay ? 'do-thi-tim-ds do-thi-tim-trong' : 'sr-only'}>
        {khongThay ? t('khung.doThi.tim.khongThay') : ''}
      </p>
    </div>
  )
}
