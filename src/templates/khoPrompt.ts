import type { PartialBlock } from '../blocknote/schema'
import { serializeHero } from '../blocknote/blocks/doc/docHeroModel'
import { ghiPrompt } from '../blocknote/blocks/prompt/promptModel'
import { ghiLuoi } from '../blocknote/blocks/prompt/luoiModel'
import { t } from '../i18n/dich'

/** Template "Kho prompt": three
 *  sample cards, one per loai, laid out by the `promptluoi` grid above them. */
export function buildKhoPrompt(): PartialBlock[] {
  return [
    { type: 'docHero', props: { data: serializeHero({ description: t('editor.mau.khoPrompt.nd.moTaHero'), badges: ['Prompt'] }) } },
    {
      type: 'callout', props: { tone: 'info' },
      content: t('editor.mau.khoPrompt.nd.huongDan', { themThe: t('editor.prompt.luoi.themThe') }),
    },
    // The grid goes ABOVE the cards: it draws them, and each card collapses
    // its own row while a grid is on the page (luoiContext.ts).
    { type: 'promptluoi', props: { source: ghiLuoi({ tieuDe: t('editor.prompt.luoi.tieuDeMacDinh') }) } },
    { type: 'prompt', props: { source: ghiPrompt({ tieuDe: t('editor.mau.khoPrompt.nd.anh.tieuDe'), loai: 'anh', prompt: t('editor.mau.khoPrompt.nd.anh.prompt'), anh: '', anhMo: '', the: [t('editor.prompt.loai.anh'), '16:9'], nguon: '', moHinh: '' }) } },
    { type: 'prompt', props: { source: ghiPrompt({ tieuDe: t('editor.mau.khoPrompt.nd.video.tieuDe'), loai: 'video', prompt: t('editor.mau.khoPrompt.nd.video.prompt'), anh: '', anhMo: '', the: [t('editor.prompt.loai.video'), '15s'], nguon: '', moHinh: '' }) } },
    { type: 'prompt', props: { source: ghiPrompt({ tieuDe: t('editor.mau.khoPrompt.nd.chat.tieuDe'), loai: 'chat', prompt: t('editor.mau.khoPrompt.nd.chat.prompt'), anh: '', anhMo: '', the: [t('editor.prompt.loai.chat')], nguon: '', moHinh: '' }) } },
    { type: 'heading', props: { level: 2 }, content: t('editor.mau.khoPrompt.nd.ghiChu') },
  ]
}
