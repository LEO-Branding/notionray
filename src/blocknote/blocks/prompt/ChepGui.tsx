import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { t } from '../../../i18n/dich'
import { useDongKhiBamNgoai } from '../../../components/useDongKhiBamNgoai'
import { DICH_CHAT, docDichCuoi, ghiDichCuoi, quyetDinhGui, type DichChatId } from './guiToiChat'
import { HuongDanDan } from './HuongDanDan'

const THOI_GIAN_CHEP_MS = 1500
const THOI_GIAN_GUI_MS = 3000

async function chepVaoClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/**
 * The "Chép" + "Gửi tới ▾" pair, shared by the prompt card, the grid cell and
 * the detail dialog — ONE implementation, because the ordering rule inside
 * `gui()` below is subtle enough that a second copy would drift.
 *
 * `gon`: the compact form used in a grid cell's hover overlay (no target
 * menu — it sends to the remembered target, which the full control sets).
 */
export function ChepGui({ prompt, gon = false }: { prompt: string; gon?: boolean }) {
  // null = nhãn mặc định "Chép": giữ cờ thay vì chuỗi để nhãn theo ngôn ngữ lúc render.
  const [nhanChep, setNhanChep] = useState<'daChep' | 'khongChep' | null>(null)
  const [dich, setDich] = useState<DichChatId>(() => docDichCuoi(localStorage))
  const [nhanGui, setNhanGui] = useState<string | null>(null)
  const [moMenu, setMoMenu] = useState(false)
  const [choMo, setChoMo] = useState<{ url: string; ten: string; daChep: boolean } | null>(null)
  const [menuLen, setMenuLen] = useState(false)
  const guiCumRef = useRef<HTMLSpanElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)

  useDongKhiBamNgoai(guiCumRef, moMenu, () => setMoMenu(false))

  // The detail dialog scrolls, so a menu opening below the button near its
  // bottom edge is clipped and needs a scroll to reach — flip it above then.
  useLayoutEffect(() => {
    if (!moMenu) { setMenuLen(false); return }
    const cum = guiCumRef.current
    const menu = menuRef.current
    if (!cum || !menu) return
    let tren = 0
    let duoi = window.innerHeight
    for (let el = cum.parentElement; el; el = el.parentElement) {
      if (!/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowY)) continue
      const r = el.getBoundingClientRect()
      tren = Math.max(tren, r.top)
      duoi = Math.min(duoi, r.bottom)
    }
    const hopCum = cum.getBoundingClientRect()
    const cao = menu.getBoundingClientRect().height
    setMenuLen(hopCum.bottom + cao > duoi && hopCum.top - cao >= tren)
  }, [moMenu])

  useEffect(() => {
    if (nhanChep === null) return
    const hen = setTimeout(() => setNhanChep(null), THOI_GIAN_CHEP_MS)
    return () => clearTimeout(hen)
  }, [nhanChep])

  useEffect(() => {
    if (nhanGui === null) return
    const hen = setTimeout(() => setNhanGui(null), THOI_GIAN_GUI_MS)
    return () => clearTimeout(hen)
  }, [nhanGui])

  async function chep() {
    setNhanChep((await chepVaoClipboard(prompt)) ? 'daChep' : 'khongChep')
  }

  async function gui(id: DichChatId) {
    setMoMenu(false)
    if (id !== dich) {
      setDich(id)
      ghiDichCuoi(localStorage, id)
    }
    const { url, chepTruoc } = quyetDinhGui(prompt, id)
    if (chepTruoc) {
      // Copy now, while this document still has focus (Chromium rejects
      // writeText with "Document is not focused" once another tab has it);
      // the tab itself opens from the hint's button, a fresh user gesture,
      // which is what Safari requires of window.open.
      const daChep = await chepVaoClipboard(prompt)
      setChoMo({ url, ten: DICH_CHAT.find((d) => d.id === id)?.ten ?? 'ChatGPT', daChep })
      return
    }
    // Synchronous with the click: Safari only allows window.open inside the
    // user gesture, and an await ahead of it would already have left it.
    moCuaSo(url)
  }

  function moCuaSo(url: string) {
    if (window.open(url, '_blank', 'noopener,noreferrer') === null) setNhanGui(t('editor.prompt.chep.trinhDuyetChan'))
  }

  async function chepLai() {
    const daChep = await chepVaoClipboard(prompt)
    setChoMo((c) => (c === null ? c : { ...c, daChep }))
  }

  const tenDich = DICH_CHAT.find((d) => d.id === dich)?.ten ?? 'ChatGPT'

  return (
    <div className="prompt-hanh-dong">
      <button type="button" className="prompt-nut" data-testid="prompt-chep" onClick={chep}>{nhanChep === null ? t('editor.prompt.chep.nhan') : t(nhanChep === 'daChep' ? 'editor.prompt.chep.daChep' : 'editor.prompt.chep.khongChep')}</button>
      <span className="prompt-gui-cum" ref={guiCumRef}>
        <button
          type="button"
          className={gon ? 'prompt-nut prompt-nut-chinh-gon' : 'prompt-nut prompt-nut-chinh'}
          data-testid="prompt-gui"
          onClick={() => gui(dich)}
        >
          {nhanGui ?? t('editor.prompt.chep.guiToi', { ten: tenDich })}
        </button>
        {!gon && (
          <button
            type="button"
            className="prompt-nut prompt-nut-mui-ten"
            data-testid="prompt-gui-menu"
            aria-label={t('editor.prompt.chep.chonDich')}
            aria-haspopup="menu"
            aria-expanded={moMenu}
            onClick={() => setMoMenu(!moMenu)}
          >
            ▾
          </button>
        )}
        {moMenu && (
          <ul className="prompt-menu" role="menu" ref={menuRef} data-huong={menuLen ? 'len' : undefined}>
            {DICH_CHAT.map((d) => (
              <li key={d.id} role="none">
                <button type="button" role="menuitem" data-testid={`prompt-gui-${d.id}`} onClick={() => gui(d.id)}>{d.ten}</button>
              </li>
            ))}
          </ul>
        )}
      </span>
      {choMo !== null && (
        <HuongDanDan
          tenDich={choMo.ten}
          daChep={choMo.daChep}
          onChepLai={chepLai}
          onMo={() => {
            setChoMo(null)
            moCuaSo(choMo.url)
          }}
          onHuy={() => setChoMo(null)}
        />
      )}
    </div>
  )
}
