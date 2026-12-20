import { GIONG_CAPCUT } from '../../blocknote/blocks/youtube/giongCapcut'
import { GIONG_OPENAI, type Dubtrack } from '../../blocknote/blocks/youtube/youtubeModel'
import type { BanLongTieng } from '../../blocknote/blocks/youtube/Player'
import { t } from '../../i18n/dich'

export type LoaiGiong = 'VieNeu' | 'CapCut' | 'OpenAI'
export interface GiongChon {
  id: string
  ten: string
}
export interface NhomGiong {
  nhom: string
  giong: GiongChon[]
}

// Cùng quy tắc tiền tố với `MAU_ID_GIONG_LOCAL` ở server/src/giongLocal.ts.
const TIEN_TO_LOCAL = 'local:'

export function loaiGiong(id: string): LoaiGiong {
  if (id.startsWith(TIEN_TO_LOCAL)) return 'VieNeu'
  return GIONG_CAPCUT.some((g) => g.voiceType === id) ? 'CapCut' : 'OpenAI'
}

// Nhãn nhóm trùng với optgroup của YoutubeBlockUI.
export function nhomGiongDub(giongLocal: readonly GiongChon[], laAdmin: boolean): NhomGiong[] {
  const nhom: NhomGiong[] = [
    { nhom: t('editor.youtube.nhomGiong.local'), giong: [...giongLocal] },
    { nhom: t('editor.youtube.nhomGiong.capcut'), giong: GIONG_CAPCUT.map((g) => ({ id: g.voiceType, ten: g.ten })) },
    // OpenAI tính phí nên chỉ admin (server cũng chặn `giong_chi_admin`).
    { nhom: t('editor.youtube.nhomGiong.openai'), giong: laAdmin ? GIONG_OPENAI.map((g) => ({ id: g, ten: g })) : [] },
  ]
  return nhom.filter((n) => n.giong.length > 0)
}

export function tenGiong(id: string, giongLocal: readonly GiongChon[]): string {
  switch (loaiGiong(id)) {
    case 'CapCut':
      return GIONG_CAPCUT.find((g) => g.voiceType === id)?.ten ?? id
    case 'VieNeu':
      return giongLocal.find((g) => g.id === id)?.ten ?? id.slice(TIEN_TO_LOCAL.length)
    default:
      return id
  }
}

export function cacBanLongTieng(dubtracks: readonly Dubtrack[], giongLocal: readonly GiongChon[]): BanLongTieng[] {
  return dubtracks.map((d) => ({ ten: tenGiong(d.giong, giongLocal), dubtrack: d }))
}

export function dongGiong(id: string, giongLocal: readonly GiongChon[]): string {
  return `${tenGiong(id, giongLocal)} · ${loaiGiong(id)}`
}
