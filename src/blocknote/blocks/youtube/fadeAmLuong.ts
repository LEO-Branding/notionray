const SO_BUOC_FADE = 10
const THOI_GIAN_FADE_MS = 250

export interface FadeAmLuong {
  /** Đổi âm lượng gốc theo 10 bước trong 250ms — cắt thẳng nghe như tiếng "bụp". */
  toi(dich: number): void
  /** Set at once, cancelling a running fade (the viewer moved the slider, or the dub stopped). */
  dat(v: number): void
  huy(): void
}

/** Original-track fade shared by the main player and the review overlay, so a dub sounds the same in both. */
export function taoFadeAmLuong(datAmLuong: (v: number) => void, batDau = 100): FadeAmLuong {
  let hienTai = batDau
  let id: ReturnType<typeof setInterval> | null = null

  function huy(): void {
    if (id === null) return
    clearInterval(id)
    id = null
  }

  return {
    toi(dich) {
      // Fade cũ còn đang chạy sẽ ghi đè fade mới vài chục ms sau đó nếu không dọn.
      huy()
      const tu = hienTai
      if (tu === dich) return
      let buoc = 0
      id = setInterval(() => {
        buoc += 1
        hienTai = Math.round(tu + ((dich - tu) * buoc) / SO_BUOC_FADE)
        datAmLuong(hienTai)
        if (buoc >= SO_BUOC_FADE) huy()
      }, THOI_GIAN_FADE_MS / SO_BUOC_FADE)
    },
    dat(v) {
      huy()
      hienTai = v
      datAmLuong(v)
    },
    huy,
  }
}
