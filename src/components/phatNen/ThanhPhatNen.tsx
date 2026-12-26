import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Player, { type DieuKhienPlayer } from '../../blocknote/blocks/youtube/Player'
import {
  baoTrangThai,
  dangKyDieuKhien,
  dong,
  huyDangKyDieuKhien,
  layPhatNen,
  onPhatNenDoi,
  phat,
  tamDung,
  tua,
} from '../../blocknote/blocks/youtube/phatNen'
import { timDoanTheoMs } from '../../blocknote/blocks/youtube/timDuLieu'
import { docAmLuongGoc, docCheDo, ghiCheDo, onCheDoDoi } from '../../blocknote/blocks/youtube/tuyChonNoi'
import { useDienThoai } from '../useDienThoai'
import { t } from '../../i18n/dich'
import type { PhatNenProps } from './PhatNen'
import './phatNen.css'

export function dinhDangThoiGian(ms: number): string {
  const giay = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0
  const h = Math.floor(giay / 3600)
  const p = Math.floor((giay % 3600) / 60)
  const s = giay % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(p).padStart(2, '0')}:${ss}` : `${p}:${ss}`
}

export default function ThanhPhatNen({ tieuDeTrang, onVeTrang }: PhatNenProps) {
  const phatNen = useSyncExternalStore(onPhatNenDoi, layPhatNen, layPhatNen)
  const dieuKhienRef = useRef<DieuKhienPlayer | null>(null)
  const [amLuongGoc, setAmLuongGoc] = useState(docAmLuongGoc)
  const dienThoai = useDienThoai()
  const cheDo = useSyncExternalStore(onCheDoDoi, docCheDo, docCheDo)
  const [sheetMo, setSheetMo] = useState(false)
  // Keyed by session so a new hand-off always shows its tile again.
  const [anPhien, setAnPhien] = useState<number | null>(null)
  // Same keying: an error of a closed session must not show on the next one.
  const [loiAm, setLoiAm] = useState<{ phien: number; thongBao: string } | null>(null)

  useEffect(() => {
    dangKyDieuKhien(dieuKhienRef)
    return () => huyDangKyDieuKhien(dieuKhienRef)
  }, [])

  // The open sheet covers the tile's usual spot; the root flag lifts the tile and the other floating
  // layers above it (see `--phat-nen-sheet-extra`).
  const sheetHienThi = dienThoai && sheetMo
  useEffect(() => {
    if (!sheetHienThi) return
    document.documentElement.dataset.phatNenSheet = 'mo'
    return () => {
      delete document.documentElement.dataset.phatNenSheet
    }
  }, [sheetHienThi])

  // Mirrors the mode on <html> so the custom properties that size the tile and lift the toast and
  // mini player follow it; keyed on the bar being shown, not on the mode alone.
  const nghe = phatNen !== null && cheDo === 'nghe'
  useEffect(() => {
    if (!nghe) return
    document.documentElement.dataset.phatNenCheDo = 'nghe'
    return () => {
      delete document.documentElement.dataset.phatNenCheDo
    }
  }, [nghe])

  // The pause in `thuGon` is a no-op until the Player registers its controller, and `tuPhat` can
  // start playback afterwards; enforcing it from state pauses a hidden tile within one state report (D6).
  const dangChay = phatNen?.trangThai.dangChay ?? false
  const bamAn = dienThoai && phatNen !== null && anPhien === phatNen.phien
  useEffect(() => {
    if (bamAn && dangChay) tamDung()
  }, [bamAn, dangChay])

  // A hidden tile frees its spot: the toast and the mini player drop back to just above the bar.
  useEffect(() => {
    if (!bamAn) return
    document.documentElement.dataset.phatNenAn = 'co'
    return () => {
      delete document.documentElement.dataset.phatNenAn
    }
  }, [bamAn])

  // Any play action reveals the tile first: YouTube policy forbids playing the video hidden.
  const batDauNghe = useCallback(() => {
    setAnPhien(null)
    phat()
  }, [])

  if (phatNen === null) return null
  const { duLieu, trangThai, phien } = phatNen
  const tieuDe = tieuDeTrang(duLieu.pageId)
  const idxDoan = timDoanTheoMs(duLieu.doan, trangThai.thoiGianMs)
  const phuDe = idxDoan === null ? '' : duLieu.doan[idxDoan].viet
  // Desktop Nghe: the subtitle takes the info column and the voice label moves under the video (R6).
  const doiCho = cheDo === 'nghe' && !dienThoai
  const coLoiAm = loiAm !== null && loiAm.phien === phien

  const thuGon = () => {
    tamDung()
    setAnPhien(phien)
  }

  const nutPhat = trangThai.amBiChan ? (
    <button type="button" className="phat-nen-nut phat-nen-bam-nghe" data-testid="phat-nen-bam-nghe" onClick={batDauNghe}>
      {t('khung.phatNen.bamNghe')}
    </button>
  ) : (
    <button
      type="button"
      className="phat-nen-nut"
      data-testid="phat-nen-phat"
      onClick={trangThai.dangChay ? tamDung : batDauNghe}
    >
      {trangThai.dangChay ? t('editor.youtube.tamDung') : t('editor.youtube.phat')}
    </button>
  )

  const thanhTien = (
    <>
      <input
        type="range"
        className="phat-nen-tien-do"
        data-testid="phat-nen-tien-do"
        aria-label={t('khung.phatNen.viTriPhat')}
        min={0}
        max={trangThai.thoiLuongMs}
        step={1000}
        value={Math.min(trangThai.thoiGianMs, trangThai.thoiLuongMs)}
        onChange={(e) => tua(Number(e.target.value))}
      />
      <span className="phat-nen-thoi-gian" data-testid="phat-nen-thoi-gian">
        {dinhDangThoiGian(trangThai.thoiGianMs)} / {dinhDangThoiGian(trangThai.thoiLuongMs)}
      </span>
    </>
  )

  const amLuong = (
    <label className="phat-nen-am-luong">
      <span className="phat-nen-am-luong-ten">{t('editor.youtube.tiengGoc')}</span>
      <input
        type="range"
        data-testid="phat-nen-am-luong-goc"
        min={0}
        max={100}
        value={amLuongGoc}
        onChange={(e) => {
          const v = Number(e.target.value)
          setAmLuongGoc(v)
          dieuKhienRef.current?.datAmLuongGoc(v)
        }}
      />
    </label>
  )

  const veTrang = (
    <button
      type="button"
      className="phat-nen-nut"
      data-testid="phat-nen-ve-trang"
      disabled={tieuDe === null}
      onClick={() => onVeTrang(duLieu.pageId)}
    >
      {t('khung.phatNen.veTrang')}
    </button>
  )

  const nutDong = (
    <button type="button" className="phat-nen-nut" data-testid="phat-nen-dong" aria-label={t('khung.trang.dong')} onClick={dong}>
      ×
    </button>
  )

  const cheDoNut = (
    <div className="phat-nen-che-do" role="group" aria-label={t('editor.youtube.cheDoXem')} data-testid="phat-nen-che-do">
      <button
        type="button"
        data-testid="phat-nen-che-do-xem"
        aria-pressed={cheDo === 'xem'}
        onClick={() => ghiCheDo('xem')}
      >
        {t('editor.youtube.xem')}
      </button>
      <button
        type="button"
        data-testid="phat-nen-che-do-nghe"
        aria-pressed={cheDo === 'nghe'}
        onClick={() => ghiCheDo('nghe')}
      >
        {t('editor.youtube.nghe')}
      </button>
    </div>
  )

  const thongTin = (
    <div className="phat-nen-thongtin">
      <span className="phat-nen-tieu-de" data-testid="phat-nen-tieu-de">
        {tieuDe === null || tieuDe === '' ? t('khung.phatNen.khongTieuDe') : tieuDe}
      </span>
      {doiCho ? (
        <span className="phat-nen-phu-de phat-nen-phu-de-thanh" data-testid="phat-nen-phu-de">
          {phuDe}
        </span>
      ) : (
        <span className="phat-nen-giong" data-testid="phat-nen-giong">
          {duLieu.nhanGiong}
        </span>
      )}
    </div>
  )

  return (
    <div className="phat-nen" data-testid="phat-nen" data-che-do={cheDo} role="region" aria-label={t('editor.youtube.phatNen')}>
      <div className="phat-nen-o" data-testid="phat-nen-o" hidden={bamAn}>
        <div className="phat-nen-video">
          <Player
            key={phien}
            videoId={duLieu.videoId}
            dubtrack={duLieu.dubtrack}
            doan={duLieu.doan}
            batDauMs={duLieu.batDauMs}
            tuPhat
            trongNen
            onTrangThai={baoTrangThai}
            onLoiAm={(thongBao) => setLoiAm(thongBao === null ? null : { phien, thongBao })}
            dieuKhienRef={dieuKhienRef}
          />
        </div>
        <div className="phat-nen-chan">
          {coLoiAm ? (
            <p className="phat-nen-phu-de phat-nen-loi-am" role="alert" data-testid="phat-nen-loi-am">
              {loiAm.thongBao}
            </p>
          ) : doiCho ? (
            <p className="phat-nen-phu-de phat-nen-giong" data-testid="phat-nen-giong">
              {duLieu.nhanGiong}
            </p>
          ) : (
            <p className="phat-nen-phu-de" data-testid="phat-nen-phu-de">
              {phuDe}
            </p>
          )}
          {dienThoai && (
            <button
              type="button"
              className="phat-nen-nut phat-nen-thu-gon"
              data-testid="phat-nen-thu-gon"
              onClick={thuGon}
            >
              {t('khung.phatNen.thuGon')}
            </button>
          )}
        </div>
      </div>

      {thongTin}

      {dienThoai ? (
        <>
          {nutPhat}
          <button
            type="button"
            className="phat-nen-nut phat-nen-mo-rong"
            data-testid="phat-nen-mo-rong"
            aria-expanded={sheetHienThi}
            aria-label={sheetHienThi ? t('khung.phatNen.dongBang') : t('khung.phatNen.moBang')}
            onClick={() => setSheetMo((v) => !v)}
          >
            {sheetHienThi ? '▾' : '▴'}
          </button>
          {sheetHienThi && (
            <div className="phat-nen-sheet" data-testid="phat-nen-sheet">
              <div className="phat-nen-dieu-khien">{thanhTien}</div>
              {amLuong}
              <div className="phat-nen-hanh-dong">
                {cheDoNut}
                {veTrang}
                {nutDong}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="phat-nen-dieu-khien">
            {nutPhat}
            {thanhTien}
          </div>
          {amLuong}
          <div className="phat-nen-hanh-dong">
            {cheDoNut}
            {veTrang}
            {nutDong}
          </div>
        </>
      )}
    </div>
  )
}
