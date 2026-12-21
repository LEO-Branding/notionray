import { useEffect, useMemo, useState } from 'react'
import { nhomGiongDub, type GiongChon } from '../components/dubbing/giongDub'
import { docVideoId } from '../blocknote/blocks/youtube/youtubeUrl'
import { COPY_LOI_TASK, docGiongLocalKemTrangThai } from '../ai/taskApi'
import { tSo, t } from '../i18n/dich'
import type { ThongTinNguoiDung } from '../sync/nguoiDungStore'

/** Câu báo trần số trang lúc tạo trang — dùng chung cho toast của `handleCreatePage`
 *  và lý do khoá nút của màn "Thêm video". */
export function cauChamTranTrang(tran: number): string {
  return tSo('khung.dub.chamTranTrang', tran)
}

export function useCheDoDub(nguoiDung: ThongTinNguoiDung | null) {
  const [giongLocalDub, setGiongLocalDub] = useState<GiongChon[]>([])
  // Chỉ kết luận "không có giọng nào" khi danh sách đã về THẬT và rỗng: chưa tải xong thì lý do khoá
  // sẽ nháy, còn tải hỏng (mất mạng, 5xx) thì đó là lỗi phía mình chứ không phải thiếu giọng.
  const [daNapGiong, setDaNapGiong] = useState(false)
  useEffect(() => {
    let huy = false
    void docGiongLocalKemTrangThai().then(({ ds, taiDuoc }) => {
      if (huy) return
      setGiongLocalDub(ds)
      setDaNapGiong(taiDuoc)
    })
    return () => {
      huy = true
    }
  }, [])
  const laAdminDub = nguoiDung?.role === 'admin'
  const nhomGiong = useMemo(() => nhomGiongDub(giongLocalDub, laAdminDub), [giongLocalDub, laAdminDub])
  // Form dùng chung: ô link ở thanh trên và ô link ở màn "Thêm video" (điện thoại) gửi cùng
  // một url + giọng.
  const [url, setUrlTho] = useState('')
  const [linkHong, setLinkHong] = useState(false)
  const [giongTay, setGiongTay] = useState<string | null>(null)
  // Giọng local tới sau (fetch): chưa chọn tay thì theo giọng đầu của nhóm đầu;
  // giọng chọn tay không còn trong danh sách thì rơi về mặc định.
  const giongChon =
    giongTay !== null && nhomGiong.some((n) => n.giong.some((g) => g.id === giongTay))
      ? giongTay
      : (nhomGiong[0]?.giong[0]?.id ?? null)
  function setUrl(v: string) {
    setUrlTho(v)
    setLinkHong(false)
  }
  // Trần ngày chỉ lộ ra khi block YouTube gửi task bị 429; giữ tới
  // hết phiên vì `/api/me` không mang số lượt đã dùng trong ngày.
  const [hetLuotNgayDub, setHetLuotNgayDub] = useState(false)
  // Lý do khoá nút "Lồng tiếng" — chỉ khi `/api/me` đã cho biết chắc; chưa
  // biết (null) thì không chặn, server vẫn là nguồn sự thật. Thiếu quyền đứng
  // trước trần trang: hết trang thì xoá bớt được, thiếu quyền thì không. Trần
  // ngày đứng cuối: tự hết sau 24 giờ.
  const loiThemVideo =
    nguoiDung !== null && !laAdminDub && nguoiDung.dubbing !== true
      ? t('khung.dub.chuaDuocDung')
      : nguoiDung !== null && daNapGiong && nhomGiong.length === 0
        ? t('khung.dub.khongCoGiong')
        : nguoiDung !== null && !laAdminDub && nguoiDung.daDung.trang >= nguoiDung.tran.trang
          ? cauChamTranTrang(nguoiDung.tran.trang)
          : hetLuotNgayDub
            ? COPY_LOI_TASK.het_luot_ngay
            : null
  /** `onTao` trả `false` khi không tạo được trang: giữ link để người dùng bấm lại.
   *  `moNeuCo` runs before the voice/allowance gate: opening a page the user already has needs neither, so it
   *  returns `true` when it opened one and nothing is created. */
  function guiVideo(
    onTao: (url: string, videoId: string, giong: string) => boolean,
    moNeuCo?: (videoId: string) => boolean,
  ) {
    const link = url.trim()
    const videoId = docVideoId(link)
    if (videoId === null) {
      setLinkHong(true)
      return
    }
    if (moNeuCo?.(videoId) === true) {
      setUrlTho('')
      return
    }
    if (giongChon === null || loiThemVideo !== null) return
    if (onTao(link, videoId, giongChon)) setUrlTho('')
  }
  /** Saving a bookmark needs neither a voice nor a creation allowance, so `loiThemVideo` does not apply.
   *  `onLuu` returns `false` when nothing was saved (workspace not open yet): the link stays. */
  function luuVideo(onLuu: (url: string, videoId: string) => boolean) {
    const link = url.trim()
    const videoId = docVideoId(link)
    if (videoId === null) {
      setLinkHong(true)
      return
    }
    if (onLuu(link, videoId)) setUrlTho('')
  }
  return {
    nhomGiong,
    giongLocal: giongLocalDub,
    setHetLuotNgayDub,
    loiThemVideo,
    url,
    setUrl,
    giongChon,
    setGiongChon: setGiongTay,
    linkHong,
    guiVideo,
    luuVideo,
  }
}
