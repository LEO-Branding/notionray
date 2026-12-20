import { memo, useEffect, useReducer, useRef, useState } from 'react'
import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptLuoiConfig } from '../../schema'
import { t, tSo } from '../../../i18n/dich'
import { AnhPrompt } from './AnhPrompt'
import { ChepGui } from './ChepGui'
import { dangKyLuoi } from './luoiContext'
import { docLuoi, docTab, ghiLuoi, ghiTab, TAT_CA } from './luoiModel'
import { gomNhom, KHOA_KHAC, nhomCua } from './nhomPrompt'
import { docPromptAnToan, ghiPrompt, NHAN_LOAI, type PromptModel } from './promptModel'
import { PromptChiTiet } from './PromptChiTiet'
import type { PromptUploadFile } from './promptContext'
import { taoBoQuet, type BlockNhu, type TheTrenTrang } from './quetThe'

/**
 * The editor API this block needs, spelled out because `createReactBlockSpec`
 * narrows `props.editor` to a schema of ONE block type (`promptluoi`) — so
 * `getBlock('…').type === 'prompt'` is a type error there, even though the
 * editor handed over at runtime is the app's full one. Casting to the real
 * schema type would mean importing `schema.ts` from a block it imports.
 */
interface EditorNhu {
  getBlock(id: string): { id: string; type: string; props: Record<string, unknown> } | undefined
  updateBlock(id: string, u: { props: { source: string } }): void
  removeBlocks(ids: readonly string[]): void
  insertBlocks(
    bs: readonly { type: string; props: { source: string } }[],
    ref: unknown,
    vt: 'after',
  ): readonly { id: string }[]
}

/**
 * The `promptluoi` block: the tab strip + masonry grid over every `prompt`
 * card of the page. Loaded through `React.lazy` from `PromptLuoi.tsx`.
 *
 * It owns no card data. The cards stay one block each (editing one writes one
 * block); this block only reads `editor.document`, the way `FormSummary`
 * does, and hides the cards it draws through `luoiContext.ts`.
 *
 * The grid is always on for readers (the read-only `/p/` page) but opt-in in
 * the editor, per viewer and per mount: the owner edits the library as
 * inline cards and only switches to the grid to check the published look.
 */
export default function PromptLuoiUI({
  block,
  editor,
  uploadFile,
}: ReactCustomBlockRenderProps<PromptLuoiConfig> & { uploadFile: PromptUploadFile | null }) {
  const { model, hopLe } = docLuoi(block.props.source)
  const suaDuoc = editor.isEditable
  const nguonHong = block.props.source !== '' && !hopLe

  // Same obligation as FormSummary: this block renders data owned by OTHER
  // blocks, so nothing in React tells it to repaint when a card changes.
  // `onChange` covers remote (CRDT) edits too. See FormSummary.tsx's docblock
  // for why `getChanges()` filtering is not worth it.
  const [, veLai] = useReducer((n: number) => n + 1, 0)
  useEffect(() => editor.onChange(veLai), [editor])

  const [batLuoi, setBatLuoi] = useState(false)
  const hienLuoi = !suaDuoc || batLuoi

  // Publish "this editor has a grid" so the cards collapse instead of drawing
  // themselves a second time.
  useEffect(() => (hienLuoi ? dangKyLuoi(editor as unknown as object) : undefined), [editor, hienLuoi])

  const [tab, setTab] = useState(() => docTab(localStorage, block.id))
  const [moId, setMoId] = useState<string | null>(null)
  const [tieuDeNhap, setTieuDeNhap] = useState(model.tieuDe)
  useEffect(() => { setTieuDeNhap(docLuoi(block.props.source).model.tieuDe) }, [block.props.source])
  const tabRef = useRef<HTMLDivElement>(null)

  const [quet] = useState(taoBoQuet)
  const the = quet(editor.document as unknown as BlockNhu[])
  const tieuDeMacDinh = t('editor.prompt.luoi.tieuDeMacDinh')
  const nhoms = gomNhom(the.map((o) => o.model))
  // A remembered tab whose group no longer exists (last card of a feature
  // deleted, or the page opened on another machine) must not show an empty
  // grid with no way back.
  const tabHienTai = tab === TAT_CA || nhoms.some((n) => n.khoa === tab) ? tab : TAT_CA
  const hienThi = tabHienTai === TAT_CA ? the : the.filter((o) => nhomCua(o.model) === tabHienTai)
  const theMo = moId === null ? null : (the.find((o) => o.id === moId) ?? null)

  // The dialog's card was deleted (here or remotely) while it was open.
  useEffect(() => {
    if (moId !== null && !the.some((o) => o.id === moId)) setMoId(null)
  }, [moId, the])

  function chonTab(khoa: string) {
    setTab(khoa)
    ghiTab(localStorage, block.id, khoa)
  }

  /**
   * Patch one field of a card. Reads the source from the EDITOR at commit
   * time, not from the scan of this render: an upload resolves several
   * renders later, and the card may have changed meanwhile (same rule as the
   * inline card's `commit`).
   */
  function ghiThe(id: string, patch: Partial<PromptModel>): boolean {
    const b = (editor as unknown as EditorNhu).getBlock(id)
    if (b === undefined || b.type !== 'prompt') return false
    const raw = (b.props as { source?: string }).source ?? ''
    const { model: cu, hopLe: cuHopLe } = docPromptAnToan(raw)
    if (raw !== '' && !cuHopLe) return false
    const source = ghiPrompt({ ...cu, ...patch })
    if (source !== raw) (editor as unknown as EditorNhu).updateBlock(id, { props: { source } })
    return true
  }

  function xoaThe(id: string) {
    setMoId(null)
    ;(editor as unknown as EditorNhu).removeBlocks([id])
  }

  /** New card, pre-tagged with the active group so it lands in the open tab. */
  function themThe() {
    const moi: PromptModel = {
      tieuDe: '', loai: 'anh', prompt: '', anh: '', anhMo: '',
      the: tabHienTai === TAT_CA || tabHienTai === KHOA_KHAC ? [] : [tabHienTai],
      nguon: '', moHinh: '',
    }
    const [b] = (editor as unknown as EditorNhu).insertBlocks(
      [{ type: 'prompt', props: { source: ghiPrompt(moi) } }],
      block,
      'after',
    )
    setMoId(b.id)
  }

  function ghiTieuDe(tieuDe: string) {
    if (nguonHong || tieuDe === model.tieuDe) return
    editor.updateBlock(block, { props: { source: ghiLuoi({ tieuDe }) } })
  }

  // Arrow keys move between tabs, the repo's roving-tabindex pattern
  // (CategoryTabs.tsx): only the selected tab is in the tab order.
  function phimTab(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const khoas = [TAT_CA, ...nhoms.map((n) => n.khoa)]
    const i = khoas.indexOf(tabHienTai)
    const ke = khoas[(i + (e.key === 'ArrowRight' ? 1 : khoas.length - 1)) % khoas.length]
    e.preventDefault()
    chonTab(ke)
    const nut = tabRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${CSS.escape(ke)}"]`)
    nut?.focus()
  }

  function nutTab(khoa: string, nhan: string, so: number) {
    const chon = khoa === tabHienTai
    return (
      <button
        key={khoa}
        type="button"
        role="tab"
        data-tab={khoa}
        data-testid={`prompt-luoi-tab-${khoa === TAT_CA ? '*' : khoa}`}
        aria-selected={chon}
        tabIndex={chon ? 0 : -1}
        className={chon ? 'prompt-luoi-tab prompt-luoi-tab-chon' : 'prompt-luoi-tab'}
        onClick={() => chonTab(khoa)}
      >
        {nhan} <span className="prompt-luoi-so">{so}</span>
      </button>
    )
  }

  return (
    <div className="prompt-luoi" data-testid="prompt-luoi">
      {nguonHong && (
        <div className="prompt-nguon-hong">
          <span>{t('editor.prompt.luoi.nguonHong')}</span>
          <pre data-testid="prompt-luoi-hong">{block.props.source}</pre>
        </div>
      )}

      <div className="prompt-luoi-dau">
        {suaDuoc && !nguonHong ? (
          <input
            className="prompt-luoi-tieu-de"
            data-testid="prompt-luoi-tieu-de"
            value={tieuDeNhap}
            placeholder={tieuDeMacDinh}
            onChange={(e) => setTieuDeNhap(e.target.value)}
            onBlur={() => ghiTieuDe(tieuDeNhap)}
          />
        ) : (
          <span className="prompt-luoi-tieu-de-xem" data-testid="prompt-luoi-tieu-de">{model.tieuDe || tieuDeMacDinh}</span>
        )}
        {suaDuoc && !hienLuoi && (
          <span className="prompt-luoi-dem" data-testid="prompt-luoi-dem">{tSo('editor.prompt.luoi.dem', the.length)}</span>
        )}
        {suaDuoc && hienLuoi && (
          <button type="button" className="prompt-nut" data-testid="prompt-luoi-them" onClick={themThe}>{t('editor.prompt.luoi.themThe')}</button>
        )}
        {suaDuoc && (
          <button
            type="button"
            className="prompt-nut"
            data-testid="prompt-luoi-bat"
            aria-pressed={batLuoi}
            onClick={() => { setBatLuoi((b) => !b); setMoId(null) }}
          >
            {batLuoi ? t('editor.prompt.luoi.xemThe') : t('editor.prompt.luoi.xemLuoi')}
          </button>
        )}
      </div>

      {hienLuoi && (<>
      <div className="prompt-luoi-tabs" role="tablist" aria-label={t('editor.prompt.luoi.nhomNhan')} ref={tabRef} onKeyDown={phimTab}>
        {nutTab(TAT_CA, t('editor.prompt.luoi.tatCa'), the.length)}
        {nhoms.map((n) => nutTab(n.khoa, n.ten, n.so))}
      </div>

      {hienThi.length === 0 ? (
        <p className="prompt-luoi-trong" data-testid="prompt-luoi-trong">
          {the.length === 0 ? t('editor.prompt.luoi.trongTatCa') : t('editor.prompt.luoi.trongNhom')}
        </p>
      ) : (
        <div className="prompt-luoi-o-ds" data-testid="prompt-luoi-o-ds">
          {hienThi.map((o) => <OLuoi key={o.id} the={o} onMo={setMoId} />)}
        </div>
      )}

      </>)}

      {hienLuoi && theMo !== null && (
        <PromptChiTiet
          model={theMo.model}
          suaDuoc={suaDuoc}
          uploadFile={uploadFile}
          onGhi={(patch) => ghiThe(theMo.id, patch)}
          onXoa={() => xoaThe(theMo.id)}
          onDong={() => setMoId(null)}
        />
      )}
    </div>
  )
}

/**
 * One grid cell. Memoised: the grid re-renders on every document change, and
 * `taoBoQuet` keeps an unchanged card's model object, so only the cells whose
 * card actually changed re-render.
 */
const OLuoi = memo(function OLuoi({ the: cell, onMo }: { the: TheTrenTrang; onMo: (id: string) => void }) {
  return (
    <div className="prompt-o">
      <button
        type="button"
        className="prompt-o-mo"
        data-testid={`prompt-o-${cell.id}`}
        onClick={() => onMo(cell.id)}
      >
        {/* No thumbnail (chat prompts, hand-made cards): show the
            beginning of the prompt instead of an empty grey box —
            that is what tells two such cells apart at a glance. */}
        {cell.model.anh !== '' ? (
          <AnhPrompt anh={cell.model.anh} anhMo={cell.model.anhMo} alt={cell.model.tieuDe} />
        ) : (
          <span className="prompt-o-chu" data-testid="prompt-chu">{cell.model.prompt}</span>
        )}
        <span className="prompt-o-ten">{cell.model.tieuDe || t('editor.prompt.the.chuaDatTen')}</span>
        <span className="prompt-chip prompt-chip-loai prompt-o-loai">{NHAN_LOAI[cell.model.loai]}</span>
        {cell.model.moHinh !== '' && (
          <span className="prompt-chip prompt-chip-mo-hinh prompt-o-mo-hinh" data-testid="prompt-o-mo-hinh" title={t('editor.prompt.the.taoBang', { moHinh: cell.model.moHinh })}>
            {cell.model.moHinh}
          </span>
        )}
      </button>
      <div className="prompt-o-lop">
        <ChepGui prompt={cell.model.prompt} gon />
      </div>
    </div>
  )
}, (a, b) => a.the.id === b.the.id && a.the.model === b.the.model && a.onMo === b.onMo)
