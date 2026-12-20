import { useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { t } from '../i18n/dich'
import Tip from './Tip'

interface IconPickerProps {
  icon: string | undefined
  onSetIcon: (icon: string | null) => void
}

// Lưới cố định — cố ý KHÔNG kéo thư viện emoji picker;
// muốn emoji khác thì dán vào ô nhập tự do bên dưới.
const EMOJI_CHOICES = [
  '📄', '📚', '📝', '📌', '📁', '🗂️', '🗓️', '✅',
  '💡', '🚀', '🎯', '🔥', '⭐', '❤️', '🏠', '🛠️',
  '💰', '📊', '🌱', '🎨', '🎵', '🍀', '☕', '🧠',
]

/**
 * Cắt theo GRAPHEME CLUSTER (`Intl.Segmenter`), KHÔNG theo code unit
 * (`.slice`). Emoji ghép ZWJ/skin-tone (vd gia đình 👨‍👩‍👧‍👦) là NHIỀU code
 * unit UTF-16 nhưng CHỈ MỘT grapheme — cắt theo code unit có thể chặt giữa
 * cặp surrogate hoặc giữa dấu nối ZWJ, sinh lone surrogate (chuỗi không hợp
 * lệ) rồi bị ghi thẳng vào Y.Doc đồng bộ vĩnh viễn tới mọi client.
 */
function truncateGraphemes(value: string, max: number): string {
  const seg = new Intl.Segmenter('vi', { granularity: 'grapheme' })
  const out: string[] = []
  for (const { segment } of seg.segment(value)) {
    if (out.length >= max) break
    out.push(segment)
  }
  return out.join('')
}

export default function IconPicker({ icon, onSetIcon }: IconPickerProps) {
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')

  function pick(value: string | null) {
    onSetIcon(value)
    setOpen(false)
    setCustom('')
  }

  return (
    <div className="icon-picker">
      <Popover.Root open={open} onOpenChange={setOpen}>
        {/* Tip bọc NGOÀI Trigger — Radix compose ref qua asChild lồng nhau
            (Trigger asChild truyền ref xuống button, Tip.Trigger asChild
            truyền tiếp xuống Popover.Trigger). */}
        <Tip label={t('khung.trang.icon.chon')}>
          <Popover.Trigger asChild>
            <button
              type="button"
              className={icon === undefined ? 'icon-picker-button empty' : 'icon-picker-button'}
              aria-label={t('khung.trang.icon.chon')}
            >
              {icon ?? '📄'}
            </button>
          </Popover.Trigger>
        </Tip>
        <Popover.Content
          className="icon-picker-popover"
          data-testid="icon-picker-popover"
          side="bottom"
          align="start"
          sideOffset={4}
        >
          <div className="icon-picker-grid">
            {EMOJI_CHOICES.map((e) => (
              <button key={e} type="button" aria-label={t('khung.trang.icon.chonEmoji', { emoji: e })} onClick={() => pick(e)}>
                {e}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder={t('khung.trang.icon.dan')}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && custom.trim() !== '') pick(truncateGraphemes(custom.trim(), 8))
            }}
          />
          {icon !== undefined && (
            <button type="button" className="icon-picker-remove" onClick={() => pick(null)}>
              {t('khung.trang.icon.go')}
            </button>
          )}
        </Popover.Content>
      </Popover.Root>
    </div>
  )
}
