import { useState } from 'react'
import { t } from '../../../i18n/dich'
import { giaiUrlTep } from '../../../lib/giaiUrlTep'

/**
 * Thumbnail at its TRUE ratio, the leo-studio trick (`OptimizedImage.tsx`):
 * the blur placeholder is a real `<img>`, so the box already has the right
 * height before the JPEG arrives, and the real image is laid over it and
 * fades in. Without a blur (hand-made cards, the 20 `user/*` records) the
 * real image alone sets the height — one reflow, still no crop.
 *
 * WHY not the card's `background-image` placeholder: a background cannot give
 * a box its height, and in a masonry column a cell that resizes after load
 * reshuffles every cell below it.
 */
export function AnhPrompt({ anh, anhMo, alt }: { anh: string; anhMo: string; alt: string }) {
  const [daTai, setDaTai] = useState(false)
  // Keyed on the URL, so a card whose image is replaced gets a fresh try.
  const [loiUrl, setLoiUrl] = useState<string | null>(null)
  if (anh === '') return <span className="prompt-anh-trong" data-testid="prompt-anh-trong" aria-hidden="true" />
  // A dead image must say so: under the blur layer the real <img> stays at
  // opacity 0, which looks exactly like an image still loading, forever.
  if (loiUrl === anh) {
    return <span className="prompt-anh-loi" data-testid="prompt-anh-loi" role="img" aria-label={alt}>{t('editor.prompt.loi.anhKhongTai')}</span>
  }
  if (anhMo === '') {
    return (
      <img
        className="prompt-anh-don"
        data-testid="prompt-anh"
        src={giaiUrlTep(anh)}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setLoiUrl(anh)}
      />
    )
  }
  return (
    <span className="prompt-anh-lop">
      <img className="prompt-anh-mo" src={giaiUrlTep(anhMo)} alt="" aria-hidden="true" />
      <img
        className="prompt-anh-that"
        data-testid="prompt-anh"
        data-tai={daTai ? '1' : undefined}
        src={giaiUrlTep(anh)}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setDaTai(true)}
        onError={() => setLoiUrl(anh)}
      />
    </span>
  )
}
