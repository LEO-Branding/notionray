import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { DubtrackBlockConfig } from '../../schema'
import { docDubtrack } from './youtubeModel'
import { localeHienTai, t, tSo } from '../../../i18n/dich'

/**
 * `dubtrack` is worker-only: no slash-menu entry inserts it (see slashMenuItems.ts).
 * The block is created by the dub-worker writing a fence directly
 * into the page's markdown, so this render only ever needs to summarize a manifest
 * that already parses — the error branch below is for a hand-edited/corrupt fence.
 */
export function DubtrackBlock({ block }: ReactCustomBlockRenderProps<DubtrackBlockConfig>) {
  const d = docDubtrack(String(block.props.source ?? ''))
  if (d === null) {
    return (
      <div data-testid="dubtrack-error">
        {t('editor.youtube.dubtrack.khongDoc')}
      </div>
    )
  }
  const tongMs = d.files.reduce((s, f) => s + f.ms, 0)
  const ngay = new Date(d.taoLuc).toLocaleString(localeHienTai())
  return (
    <div data-testid="dubtrack-block" className="dubtrack-block">
      {t('editor.youtube.dubtrack.tomTat', {
        giong: d.giong,
        phut: tSo('editor.youtube.dubtrack.phut', Math.round(tongMs / 60000)),
        tep: tSo('editor.youtube.dubtrack.tep', d.files.length),
        ngay,
      })}
    </div>
  )
}
