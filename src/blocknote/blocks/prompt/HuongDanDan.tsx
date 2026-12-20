import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../../i18n/dich'

function phimDan(): string {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘V' : 'Ctrl+V'
}

/**
 * Shown when the prompt cannot travel in the URL (Gemini, or a prompt over
 * TRAN_KY_TU_URL). The new tab is opened from THIS dialog's button, not from
 * the send click: opening it straight away moves focus to the target site,
 * and any hint left on this page is never seen — a first-time user then has
 * an empty chat box and no idea the prompt is on the clipboard.
 *
 * Portaled to <body> so it works the same from a card, a grid cell (whose
 * overlay only shows on hover) and the detail dialog.
 */
export function HuongDanDan({
  tenDich,
  daChep,
  onChepLai,
  onMo,
  onHuy,
}: {
  tenDich: string
  daChep: boolean
  onChepLai: () => void
  onMo: () => void
  onHuy: () => void
}) {
  const moRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    moRef.current?.focus()
  }, [])

  return createPortal(
    <div
      className="prompt-huong-dan-nen"
      // Same stop as the detail dialog's panel: a click in here must not
      // bubble (through the React tree) into whatever rendered the card.
      onMouseDown={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onHuy()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        // The detail dialog closes on a document-level Escape; this one only
        // closes the hint in front of it.
        e.stopPropagation()
        onHuy()
      }}
    >
      <div className="prompt-huong-dan" data-testid="prompt-huong-dan" role="dialog" aria-modal="true" aria-labelledby="prompt-huong-dan-tieu-de">
        <h3 id="prompt-huong-dan-tieu-de" className="prompt-huong-dan-tieu-de">
          {daChep ? t('editor.prompt.huongDan.daChepTieuDe') : t('editor.prompt.huongDan.chuaChepTieuDe')}
        </h3>
        {daChep ? (
          <p>
            {t('editor.prompt.huongDan.daChepTruoc', { ten: tenDich })} <kbd>{phimDan()}</kbd> {t('editor.prompt.huongDan.daChepSau')}
          </p>
        ) : (
          <p>
            {t('editor.prompt.huongDan.chuaChepNoiDung', { ten: tenDich })}
          </p>
        )}
        <div className="prompt-huong-dan-nut">
          {!daChep && (
            <button type="button" className="prompt-nut" data-testid="prompt-huong-dan-chep-lai" onClick={onChepLai}>
              {t('editor.prompt.huongDan.chepThuLai')}
            </button>
          )}
          <button type="button" className="prompt-nut" data-testid="prompt-huong-dan-huy" onClick={onHuy}>{t('editor.prompt.huongDan.huy')}</button>
          <button type="button" className="prompt-nut prompt-nut-mo" data-testid="prompt-huong-dan-mo" ref={moRef} onClick={onMo}>
            {t('editor.prompt.huongDan.mo', { ten: tenDich })}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
