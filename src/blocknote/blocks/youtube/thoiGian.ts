const MAU = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\.(\d))?$/

export function docThoiGianMs(chuoi: string): number | null {
  const m = MAU.exec(chuoi.trim())
  if (m === null) return null
  const gio = m[1] === undefined ? 0 : Number(m[1])
  const phut = Number(m[2])
  const giay = Number(m[3])
  const phanMuoi = m[4] === undefined ? 0 : Number(m[4])
  if (phut > 59 || giay > 59) return null
  return ((gio * 60 + phut) * 60 + giay) * 1000 + phanMuoi * 100
}

export function docKhoang(chuoi: string): { batDauMs: number; ketThucMs: number } | null {
  const phan = chuoi.split(/\s*[–-]\s*/)
  if (phan.length !== 2) return null
  const batDauMs = docThoiGianMs(phan[0] ?? '')
  const ketThucMs = docThoiGianMs(phan[1] ?? '')
  if (batDauMs === null || ketThucMs === null || ketThucMs <= batDauMs) return null
  return { batDauMs, ketThucMs }
}
