import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { isSafeBlockUrl } from '../../../lib/safeUrl'
import { t } from '../../../i18n/dich'
import { AnhPrompt } from './AnhPrompt'
import { ChepGui } from './ChepGui'
import { anhTuClipboard } from './danAnh'
import { CAC_LOAI, ghiPrompt, NHAN_LOAI, type LoaiPrompt, type PromptModel } from './promptModel'
import type { PromptUploadFile } from './promptContext'

const O_FOCUS = 'a[href], button:not([disabled]), input:not([disabled]):not([hidden]), select:not([disabled]), textarea:not([disabled])'

function ghiThe(chuoi: string): string[] {
  return chuoi.split(',').map((nhan) => nhan.trim()).filter((nhan) => nhan !== '')
}

/**
 * Detail view of one grid cell. Holds NO card state of its own: every field
 * commits straight to the source block through `onGhi` (the grid knows the
 * block id), so a card edited here and the same card edited in a plain note
 * go through the same `props.source` patch path.
 *
 * `model` comes back down from the document on every change, which is what
 * makes a remote edit land here while the dialog is open.
 */
export function PromptChiTiet({
  model,
  suaDuoc,
  uploadFile,
  onGhi,
  onXoa,
  onDong,
}: {
  model: PromptModel
  suaDuoc: boolean
  uploadFile: PromptUploadFile | null
  /** false = the card is gone or unreadable, nothing was written. */
  onGhi: (patch: Partial<PromptModel>) => boolean
  onXoa: () => void
  onDong: () => void
}) {
  const [nhap, setNhap] = useState(model)
  // The tag field keeps the RAW text: parsing on every keystroke would drop the
  // comma or space just typed, so no second tag and no multi-word tag.
  const [theNhap, setTheNhap] = useState(() => model.the.join(', '))
  const [loiAnh, setLoiAnh] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const modelRef = useRef(model)
  modelRef.current = model

  // Resync when the card changes from OUTSIDE (another machine, or the source
  // block edited elsewhere). Keyed on the serialised card, not on `model`: the
  // grid re-scans the document on every change and hands down a NEW object
  // each time, so an edit anywhere on the page would wipe the field being typed.
  const khoa = ghiPrompt(model)
  useEffect(() => {
    setNhap(modelRef.current)
    setTheNhap(modelRef.current.the.join(', '))
  }, [khoa])

  // Fields commit on blur, and neither Escape nor a backdrop mousedown blurs
  // them before the dialog unmounts — closing commits whatever draft still
  // differs from the card.
  function dong() {
    const m = modelRef.current
    const patch: Partial<PromptModel> = {}
    if (nhap.tieuDe !== m.tieuDe) patch.tieuDe = nhap.tieuDe
    if (nhap.prompt !== m.prompt) patch.prompt = nhap.prompt
    if (nhap.moHinh !== m.moHinh) patch.moHinh = nhap.moHinh
    const the = ghiThe(theNhap)
    if (the.join('\n') !== m.the.join('\n')) patch.the = the
    if (nhap.anh !== m.anh && isSafeBlockUrl(nhap.anh)) {
      patch.anh = nhap.anh
      patch.anhMo = ''
    }
    if (suaDuoc && Object.keys(patch).length > 0) onGhi(patch)
    onDong()
  }
  const dongRef = useRef(dong)
  dongRef.current = dong

  useEffect(() => {
    // Focus the panel so Escape and Tab start inside the dialog; without it
    // the keyboard stays on the cell button behind the overlay. On close,
    // focus goes back to whatever opened the dialog (the grid cell), unless
    // it left the page meanwhile.
    const moTu = document.activeElement
    panelRef.current?.focus()
    return () => {
      if (moTu instanceof HTMLElement && moTu.isConnected) moTu.focus()
    }
  }, [])

  // `aria-modal` promises the page behind is out of reach: Tab wraps inside.
  function giuTab(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab' || panelRef.current === null) return
    const ds = [...panelRef.current.querySelectorAll<HTMLElement>(O_FOCUS)]
    if (ds.length === 0) return
    const dau = ds[0]
    const cuoi = ds[ds.length - 1]
    const dangO = document.activeElement
    if (e.shiftKey && (dangO === dau || dangO === panelRef.current)) {
      e.preventDefault()
      cuoi.focus()
    } else if (!e.shiftKey && dangO === cuoi) {
      e.preventDefault()
      dau.focus()
    }
  }

  useEffect(() => {
    function phim(e: KeyboardEvent) {
      if (e.key === 'Escape') dongRef.current()
    }
    document.addEventListener('keydown', phim)
    return () => document.removeEventListener('keydown', phim)
  }, [])

  async function taiLenRoiGhi(file: File) {
    if (uploadFile === null) {
      setLoiAnh(t('editor.prompt.loi.taiAnh'))
      return
    }
    try {
      // The card can be deleted (here or remotely) while the upload runs.
      setLoiAnh(onGhi({ anh: await uploadFile(file), anhMo: '' }) ? null : t('editor.prompt.loi.theMat'))
    } catch (err) {
      const thongDiep = err instanceof Error ? err.message : ''
      setLoiAnh(thongDiep !== '' ? thongDiep : t('editor.prompt.loi.taiAnh'))
    }
  }

  async function chonFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      await taiLenRoiGhi(file)
    } finally {
      e.target.value = ''
    }
  }

  async function danAnh(e: ClipboardEvent<HTMLDivElement>) {
    const file = anhTuClipboard(e.clipboardData)
    if (file === null) return
    e.preventDefault()
    await taiLenRoiGhi(file)
  }

  function ghiAnhUrl() {
    if (!isSafeBlockUrl(nhap.anh)) {
      setLoiAnh(t('editor.prompt.loi.urlAnhSai'))
      return
    }
    onGhi({ anh: nhap.anh, anhMo: nhap.anh === model.anh ? model.anhMo : '' })
  }

  // Portaled to <body>: rendered inside the block, the fixed backdrop lost to
  // the sticky `.main-topbar` (z 30), which stayed bright above the overlay.
  return createPortal(
    <div
      className="prompt-chitiet-nen"
      data-testid="prompt-chitiet-nen"
      // Backdrop click closes; a click inside the panel must not bubble out
      // as a backdrop click, hence the stopPropagation on the panel.
      onMouseDown={dong}
    >
      <div
        className="prompt-chitiet"
        data-testid="prompt-chitiet"
        role="dialog"
        aria-modal="true"
        aria-label={model.tieuDe || t('editor.prompt.the.chuaDatTen')}
        tabIndex={-1}
        ref={panelRef}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={giuTab}
      >
        {/* No image column at all when there is no thumbnail: the dialog is
            about the prompt text, and an empty grey box would just push it
            into half the width. */}
        {model.anh !== '' && (
          <div className="prompt-chitiet-anh">
            <a href={model.anh} target="_blank" rel="noopener noreferrer">
              <AnhPrompt anh={model.anh} anhMo={model.anhMo} alt={model.tieuDe} />
            </a>
          </div>
        )}

        <div className="prompt-chitiet-than">
          <div className="prompt-chitiet-dau">
            {suaDuoc ? (
              <input
                className="prompt-sua-tieu-de"
                data-testid="prompt-chitiet-tieu-de"
                value={nhap.tieuDe}
                placeholder={t('editor.prompt.the.tieuDeGoiY')}
                onChange={(e) => setNhap({ ...nhap, tieuDe: e.target.value })}
                onBlur={() => onGhi({ tieuDe: nhap.tieuDe })}
              />
            ) : (
              <h3 className="prompt-chitiet-ten" data-testid="prompt-chitiet-tieu-de">{model.tieuDe || t('editor.prompt.the.chuaDatTen')}</h3>
            )}
            <button type="button" className="prompt-nut" data-testid="prompt-chitiet-dong" onClick={dong}>{t('editor.prompt.chiTiet.dong')}</button>
          </div>

          <span className="prompt-chips">
            {suaDuoc ? (
              <select
                className="prompt-chip prompt-chip-loai"
                data-testid="prompt-chitiet-loai"
                value={nhap.loai}
                onChange={(e) => {
                  const loai = e.target.value as LoaiPrompt
                  setNhap({ ...nhap, loai })
                  onGhi({ loai })
                }}
              >
                {CAC_LOAI.map((l) => <option key={l} value={l}>{NHAN_LOAI[l]}</option>)}
              </select>
            ) : (
              <span className="prompt-chip prompt-chip-loai">{NHAN_LOAI[model.loai]}</span>
            )}
            {!suaDuoc && model.the.map((nhan, i) => <span key={`${nhan}-${i}`} className="prompt-chip">{nhan}</span>)}
            {!suaDuoc && model.moHinh !== '' && (
              <span className="prompt-chip prompt-chip-mo-hinh" data-testid="prompt-chitiet-mo-hinh">{t('editor.prompt.the.taoBang', { moHinh: model.moHinh })}</span>
            )}
          </span>

          {suaDuoc ? (
            <textarea
              className="prompt-sua-prompt"
              data-testid="prompt-chitiet-prompt"
              value={nhap.prompt}
              placeholder={t('editor.prompt.the.danPromptGoiY')}
              rows={10}
              onChange={(e) => setNhap({ ...nhap, prompt: e.target.value })}
              onBlur={() => onGhi({ prompt: nhap.prompt })}
            />
          ) : (
            <div className="prompt-chitiet-noi-dung" data-testid="prompt-chitiet-prompt">{model.prompt}</div>
          )}

          {suaDuoc && (
            <>
              <input
                className="prompt-sua-anh-url"
                data-testid="prompt-chitiet-the"
                value={theNhap}
                placeholder={t('editor.prompt.chiTiet.theGoiY')}
                onChange={(e) => setTheNhap(e.target.value)}
                onBlur={() => onGhi({ the: ghiThe(theNhap) })}
              />
              <input
                className="prompt-sua-anh-url"
                data-testid="prompt-chitiet-mo-hinh"
                value={nhap.moHinh}
                placeholder={t('editor.prompt.the.moHinhGoiY')}
                onChange={(e) => setNhap({ ...nhap, moHinh: e.target.value })}
                onBlur={() => onGhi({ moHinh: nhap.moHinh })}
              />
              <div className="prompt-sua-anh" data-testid="prompt-chitiet-anh-hang" onPaste={danAnh}>
                <input
                  className="prompt-sua-anh-url"
                  data-testid="prompt-chitiet-anh-url"
                  value={nhap.anh}
                  placeholder={t('editor.prompt.the.urlAnhGoiY')}
                  onChange={(e) => setNhap({ ...nhap, anh: e.target.value })}
                  onBlur={ghiAnhUrl}
                />
                <button type="button" className="prompt-sua-anh-file" data-testid="prompt-chitiet-anh-nut" onClick={() => fileRef.current?.click()}>
                  {t('editor.prompt.the.taiAnh')}
                </button>
                <input ref={fileRef} type="file" accept="image/*" data-testid="prompt-chitiet-anh-file" onChange={chonFile} hidden />
                <span className="prompt-dan-goi-y">{t('editor.prompt.the.danAnhGoiY')}</span>
                {loiAnh !== null && <span className="prompt-loi-anh" data-testid="prompt-chitiet-loi-anh" role="alert">{loiAnh}</span>}
              </div>
            </>
          )}

          <div className="prompt-chitiet-hanh-dong">
            <ChepGui prompt={model.prompt} />
            {suaDuoc && (
              <button type="button" className="prompt-nut prompt-nut-xoa" data-testid="prompt-chitiet-xoa" onClick={onXoa}>
                {t('editor.prompt.chiTiet.xoaThe')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
