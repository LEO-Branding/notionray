import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type ClipboardEvent } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptBlockConfig } from '../../schema'
import { isSafeBlockUrl } from '../../../lib/safeUrl'
import { giaiUrlTep } from '../../../lib/giaiUrlTep'
import { t } from '../../../i18n/dich'
import { CAC_LOAI, docPrompt, docPromptAnToan, ghiPrompt, NHAN_LOAI, type LoaiPrompt, type PromptModel } from './promptModel'
import { ChepGui } from './ChepGui'
import { anhTuClipboard } from './danAnh'
import { coLuoi, onLuoiDoi } from './luoiContext'
import type { PromptUploadFile } from './promptContext'

const THOI_GIAN_LOI_MS = 3000

/**
 * Quoted `url()`: an unquoted token ends at the first ')' or whitespace, so a
 * value carrying either would leak out of the declaration. The scheme itself
 * is already restricted upstream in `docPrompt`.
 */
function nenAnhMo(anhMo: string): string {
  return `url("${anhMo.replace(/["\\]/g, '\\$&')}")`
}

/**
 * Real card of the `prompt` block, loaded via `React.lazy` from `PromptBlock.tsx` —
 * same shape as `YoutubeBlockUI.tsx`/`DubtrackBlock.tsx`: `content: 'none'` so
 * there is no nested ProseMirror content, no `contentEditable={false}` needed.
 */
export default function PromptBlockUI({
  block,
  editor,
  uploadFile,
}: ReactCustomBlockRenderProps<PromptBlockConfig> & { uploadFile: PromptUploadFile | null }) {
  const { model, hopLe } = docPromptAnToan(block.props.source)
  const suaDuoc = editor.isEditable
  // Non-empty text we cannot parse: the card shows it verbatim and refuses to
  // commit over it (see `commit`), so every field and the upload control are
  // disabled too — an enabled input whose blur goes nowhere would just eat
  // what was typed. '' is the normal state of a block just inserted from the
  // slash menu, not a broken one.
  const nguonHong = block.props.source !== '' && !hopLe
  const khoa = nguonHong

  // Draft for the text inputs: typing does not dispatch on every keystroke,
  // only on blur (or immediately for the <select>). Resync when `source`
  // changes from OUTSIDE (edited on another machine) — not keyed on block.id
  // since PromptBlock does not remount on id.
  const [nhap, setNhap] = useState<PromptModel>(model)
  useEffect(() => { setNhap(docPrompt(block.props.source)) }, [block.props.source])

  const [loiAnh, setLoiAnh] = useState<string | null>(null)
  const [bung, setBung] = useState(false)
  const [tran, setTran] = useState(false)
  const noiDungRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Latest-value ref for `commit` below — same pattern as `ctxRef` in
  // YoutubeBlockUI.tsx: an upload's `commit` call resumes AFTER an `await`,
  // possibly several renders later (another field committed, or a remote
  // edit landed), so it must read the source at COMMIT TIME, not the one
  // closed over when the upload started.
  const sourceRef = useRef(block.props.source)
  sourceRef.current = block.props.source

  // A `promptluoi` block on the same page already draws every card as a grid
  // cell; drawing the card here as well would duplicate all 528 of them and
  // mount 528 sets of inputs. See luoiContext.ts for why this is published by
  // the grid instead of scanned per card.
  const anTheoLuoi = useSyncExternalStore(onLuoiDoi, () => coLuoi(editor), () => false)

  // "Xem thêm" only shows when the 3-line clamp actually cuts off text.
  useEffect(() => {
    const el = noiDungRef.current
    if (el) setTran(el.scrollHeight > el.clientHeight + 1)
  }, [model.prompt, bung])

  useEffect(() => {
    if (loiAnh === null) return
    const hen = setTimeout(() => setLoiAnh(null), THOI_GIAN_LOI_MS)
    return () => clearTimeout(hen)
  }, [loiAnh])

  // Patch EACH field onto the current model (read from `sourceRef`, NOT the
  // `model`/`nhap` render closures): two consecutive commits (e.g. title
  // then loai right after) must not carry over the OTHER field's draft, and
  // a commit resuming after an async gap (image upload) must not revert a
  // field that changed while it was in flight.
  function commit(patch: Partial<PromptModel>) {
    const raw = sourceRef.current
    const { model: base, hopLe: baseHopLe } = docPromptAnToan(raw)
    // Text we could not parse is content the user can still rescue by hand;
    // serialising an empty model over it on the first blur would destroy it.
    if (raw !== '' && !baseHopLe) return
    const source = ghiPrompt({ ...base, ...patch })
    // updateBlock always dispatches a transaction; skip when nothing changed.
    if (source === sourceRef.current) return
    editor.updateBlock(block, { props: { source } })
  }

  async function taiLenRoiGhi(file: File) {
    if (uploadFile === null) {
      setLoiAnh(t('editor.prompt.loi.taiAnh'))
      return
    }
    try {
      const url = await uploadFile(file)
      commit({ anh: url, anhMo: '' })
    } catch (err) {
      // fileUpload.ts already throws a Vietnamese, user-facing message (no
      // key, over 10 MB, quota) — that is the one the user can act on.
      const thongDiep = err instanceof Error ? err.message : ''
      setLoiAnh(thongDiep !== '' ? thongDiep : t('editor.prompt.loi.taiAnh'))
    }
  }

  async function chonFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || khoa) return
    try {
      await taiLenRoiGhi(file)
    } finally {
      e.target.value = ''
    }
  }

  // Ctrl+V of a screenshot anywhere in the thumbnail row. `preventDefault`
  // only once a file was taken: a paste that is really text must still land
  // in the URL input under the cursor.
  async function danAnh(e: ClipboardEvent<HTMLDivElement>) {
    if (khoa) return
    const file = anhTuClipboard(e.clipboardData)
    if (file === null) return
    e.preventDefault()
    await taiLenRoiGhi(file)
  }

  // The stored value is sanitised on every read (`docPrompt`), but a raw
  // `javascript:` string must not sit in `props.source` for a third-party
  // fence reader to find; refuse it here and keep the draft so it can be
  // corrected.
  function commitAnhUrl() {
    if (!isSafeBlockUrl(nhap.anh)) {
      setLoiAnh(t('editor.prompt.loi.urlAnhSai'))
      return
    }
    commit({ anh: nhap.anh, anhMo: nhap.anh === model.anh ? model.anhMo : '' })
  }

  const coAnh = model.anh !== ''

  // Marker, not `null`: BlockNote still needs an element for the block's node
  // view, and the `.bn-block-outer:has(… .prompt-the-an)` rule (prompt.css) is what
  // collapses the row the block would otherwise leave behind. Only cards the
  // grid draws collapse (`quetThe` keeps exactly the `hopLe` ones): an empty
  // card fresh from the slash menu, or a broken one with its rescue view,
  // would otherwise show nowhere at all.
  if (anTheoLuoi && hopLe) return <div className="prompt-the-an" data-testid="prompt-the-an" />

  return (
    <div className="prompt-the" data-testid="prompt-block" data-loai={model.loai}>
      {coAnh && (
        <a
          className="prompt-anh-khung"
          href={giaiUrlTep(model.anh)}
          target="_blank"
          rel="noopener noreferrer"
          style={model.anhMo ? { backgroundImage: nenAnhMo(giaiUrlTep(model.anhMo)) } : undefined}
        >
          <img className="prompt-anh" data-testid="prompt-anh" src={giaiUrlTep(model.anh)} alt={model.tieuDe} loading="lazy" decoding="async" />
        </a>
      )}
      <div className="prompt-than">
        {nguonHong && (
          <div className="prompt-nguon-hong">
            {/* No live-region role: the notice is part of the card's initial
                render (a live region announces changes, not content already
                there), and the disabled fields carry the same meaning. */}
            <span>{t('editor.prompt.the.nguonHong')}</span>
            <pre data-testid="prompt-source-hong">{block.props.source}</pre>
          </div>
        )}
        <div className="prompt-dau">
          {suaDuoc ? (
            <input
              className="prompt-sua-tieu-de"
              data-testid="prompt-sua-tieu-de"
              value={nhap.tieuDe}
              placeholder={t('editor.prompt.the.tieuDeGoiY')}
              disabled={khoa}
              onChange={(e) => setNhap({ ...nhap, tieuDe: e.target.value })}
              onBlur={() => commit({ tieuDe: nhap.tieuDe })}
            />
          ) : (
            <span className="prompt-tieu-de" data-testid="prompt-tieu-de">{model.tieuDe || t('editor.prompt.the.chuaDatTen')}</span>
          )}
          <span className="prompt-chips">
            {suaDuoc ? (
              <select
                className="prompt-chip prompt-chip-loai"
                data-testid="prompt-sua-loai"
                value={nhap.loai}
                disabled={khoa}
                onChange={(e) => {
                  const loai = e.target.value as LoaiPrompt
                  setNhap({ ...nhap, loai })
                  commit({ loai })
                }}
              >
                {CAC_LOAI.map((l) => <option key={l} value={l}>{NHAN_LOAI[l]}</option>)}
              </select>
            ) : (
              <span className="prompt-chip prompt-chip-loai">{NHAN_LOAI[model.loai]}</span>
            )}
            {/* Keyed by index too: `the` is untrusted input and may repeat a tag. */}
            {model.the.map((nhan, i) => <span key={`${nhan}-${i}`} className="prompt-chip">{nhan}</span>)}
            {!suaDuoc && model.moHinh !== '' && (
              <span className="prompt-chip prompt-chip-mo-hinh" data-testid="prompt-mo-hinh">{t('editor.prompt.the.taoBang', { moHinh: model.moHinh })}</span>
            )}
          </span>
        </div>

        {suaDuoc ? (
          <textarea
            className="prompt-sua-prompt"
            data-testid="prompt-sua-prompt"
            value={nhap.prompt}
            placeholder={t('editor.prompt.the.danPromptGoiY')}
            rows={4}
            disabled={khoa}
            onChange={(e) => setNhap({ ...nhap, prompt: e.target.value })}
            onBlur={() => commit({ prompt: nhap.prompt })}
          />
        ) : (
          <>
            <div ref={noiDungRef} className="prompt-noi-dung" data-testid="prompt-noi-dung" data-bung={bung ? '1' : undefined}>
              {model.prompt}
            </div>
            {(tran || bung) && (
              <button type="button" className="prompt-xem-them" data-testid="prompt-xem-them" onClick={() => setBung(!bung)}>
                {bung ? t('editor.prompt.the.thuGon') : t('editor.prompt.the.xemThem')}
              </button>
            )}
          </>
        )}

        {suaDuoc && (
          <div className="prompt-sua-anh" data-testid="prompt-sua-anh" onPaste={danAnh}>
            <input
              className="prompt-sua-anh-url"
              data-testid="prompt-sua-anh-url"
              value={nhap.anh}
              placeholder={t('editor.prompt.the.urlAnhGoiY')}
              disabled={khoa}
              onChange={(e) => setNhap({ ...nhap, anh: e.target.value })}
              onBlur={commitAnhUrl}
            />
            {/* Real button driving a hidden input — the repo pattern from
                DataSection.tsx: a <label> wrapping the input is not reachable
                by keyboard. */}
            <button
              type="button"
              className="prompt-sua-anh-file"
              data-testid="prompt-sua-anh-nut"
              disabled={khoa}
              onClick={() => fileRef.current?.click()}
            >
              {t('editor.prompt.the.taiAnh')}
            </button>
            <span className="prompt-dan-goi-y">{t('editor.prompt.the.danAnhGoiY')}</span>
            <input ref={fileRef} type="file" accept="image/*" data-testid="prompt-sua-anh-file" disabled={khoa} onChange={chonFile} hidden />
            {loiAnh !== null && (
              <span className="prompt-loi-anh" data-testid="prompt-loi-anh" role="alert">{loiAnh}</span>
            )}
          </div>
        )}

        {suaDuoc && (
          <input
            className="prompt-sua-anh-url"
            data-testid="prompt-sua-mo-hinh"
            value={nhap.moHinh}
            placeholder={t('editor.prompt.the.moHinhGoiY')}
            disabled={khoa}
            onChange={(e) => setNhap({ ...nhap, moHinh: e.target.value })}
            onBlur={() => commit({ moHinh: nhap.moHinh })}
          />
        )}

        <ChepGui prompt={model.prompt} />
      </div>
    </div>
  )
}
