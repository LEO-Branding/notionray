import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheDoDienContext, type CheDoDien } from '../blocknote/blocks/form/cheDoDien'
import { t } from '../i18n/dich'
import { NHAP_RONG, docNhap, ghiNhap, nopForm, xoaNhap, type NhapForm } from './formNhap'

interface Props {
  slug: string
  yeuCauDanhTinh: boolean
  dongNhan: boolean
  /** Server đã ghi nhận người này nộp form đích danh này — thay cả form bằng một dòng. */
  daNop: boolean
  /** Danh tính thật từ SSO (link đích danh) — ẩn ô tự khai, hiện "Nộp với tư cách". null = form thường. */
  nguoiNop: { email: string } | null
  /** Chính là <Editor editable={false}> do PublicPage truyền vào — file này KHÔNG import Editor. */
  children: ReactNode
}

type TrangThai =
  | { kind: 'dien' }
  | { kind: 'dang-gui' }
  | { kind: 'xong' }
  | { kind: 'dong' }
  /** 404 vĩnh viễn — link thu hồi/không còn form; không có nút gửi, nháp giữ nguyên. */
  | { kind: 'mat' }
  /** Đã nộp từ trước (prop `daNop` lúc mount, hoặc 409 `da-nop` đua hai tab). */
  | { kind: 'da-nop' }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Tìm block theo `data-id` rồi cuộn tới. So `dataset.id` thay vì dựng CSS
 * selector: `CSS.escape` KHÔNG tồn tại trong jsdom (đã đo, cùng bẫy đã gặp ở
 * `PublicToc.tsx`) nên dựng selector là mọi test cuộn-tới-lỗi chết bằng
 * TypeError; so chuỗi cũng miễn nhiễm với ký tự đặc biệt trong id.
 */
function cuonToiBlock(id: string): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-id]')) {
    if (el.dataset.id === id) {
      el.scrollIntoView({ block: 'center' })
      return
    }
  }
}

/**
 * Lớp điền của trang form công khai — chunk lazy, chỉ nạp khi `cheDo === 'form'`.
 * Câu trả lời sống ở state đây và đi xuống `formQuestion` qua context; Y.Doc
 * của trang không nhận transaction nào. Nháp ghi localStorage theo slug.
 */
export default function FormDien({ slug, yeuCauDanhTinh, dongNhan, daNop, nguoiNop, children }: Props) {
  const [nhap, setNhap] = useState<NhapForm>(() => docNhap(slug))
  const [trangThai, setTrangThai] = useState<TrangThai>(daNop ? { kind: 'da-nop' } : dongNhan ? { kind: 'dong' } : { kind: 'dien' })
  const [loi, setLoi] = useState<string | null>(null)
  // Chủ trang có thể BẬT yêu cầu danh tính sau khi khách đã mở trang (dữ liệu
  // này chỉ đọc MỘT lần lúc tải trang, không polling) — server là nguồn sự
  // thật cuối cùng: nhận `thieu-danh-tinh` ở lượt gửi thì bật cờ này lên NGAY,
  // để khách không rơi vào ngõ cụt "báo thiếu nhưng không có ô nào để điền".
  const [canDanhTinh, setCanDanhTinh] = useState(yeuCauDanhTinh)
  // Block server vừa từ chối — đi xuống `formQuestion` qua context để tô viền.
  // Mảng vì `thieu-bat-buoc` (server) trả MỌI câu thiếu một lượt; các
  // mã khác chỉ một phần tử. Khách sửa câu nào thì bỏ dấu câu đó, câu khác giữ.
  const [loiBlockIds, setLoiBlockIds] = useState<readonly string[]>([])
  const setLoiBlockId = (id: string | null) => setLoiBlockIds(id === null ? [] : [id])
  // Ghi nháp NGAY sau mỗi đổi, không debounce: một lỗi mạng lúc gửi phải thấy
  // nháp đã nằm sẵn trong localStorage ngay khi banner lỗi hiện ra, không phải
  // chờ hết một hẹn giờ — mất phản hồi của khách ngay lúc mạng chập chờn là
  // đúng lúc tệ nhất để mất nó.
  //
  // KHÔNG ghi khi `nhap` vẫn còn là `NHAP_RONG` (so bằng identity — `docNhap`
  // và `setNhap(NHAP_RONG)` đều trả/đặt ĐÚNG hằng số này khi rỗng): nếu không,
  // MỌI khách mở trang form đều ghi một key rỗng vào localStorage ngay lúc
  // mount, và sau "Gửi phản hồi khác" nó ghi đè lại ngay sau khi `xoaNhap` vừa
  // xoá — hai lượt ghi vô nghĩa cho một dữ liệu không có gì để giữ.
  //
  // Kết quả ghi giữ trong ref (không phải state — chỉ handler gửi đọc, không
  // vẽ gì): banner lỗi mạng chỉ được hứa "vẫn được giữ trên máy này" khi lượt
  // ghi gần nhất thật sự thành công.
  const nhapDaLuuRef = useRef(true)
  useEffect(() => {
    if (nhap !== NHAP_RONG) nhapDaLuuRef.current = ghiNhap(slug, nhap)
  }, [slug, nhap])

  const dat = useCallback((blockId: string, giaTri: string[]) => {
    setNhap((n) => ({ ...n, traLoi: { ...n.traLoi, [blockId]: giaTri } }))
    // Khách sửa đúng câu bị đánh dấu → bỏ dấu; sửa câu khác thì dấu vẫn còn.
    setLoiBlockIds((ds) => (ds.includes(blockId) ? ds.filter((id) => id !== blockId) : ds))
  }, [])
  // Câu bắt buộc đang có mặt trên trang (blockId → đã trả lời chưa), do
  // `formQuestion` báo danh qua context. `formQuestion` tự tính boolean này
  // bằng `isAnswered` (nó đã đứng trong chunk Editor) — FormDien KHÔNG import
  // giá trị nào từ `formModel.ts`: phép đo cho thấy làm vậy khiến Rollup
  // tách `formModel` thành chunk chia sẻ giữa chunk Editor và chunk FormDien,
  // và tên chunk mới đó lọt vào mảng preload-deps của entry (+15 B gzip, vượt
  // trần `publicEntrySize`). Map mới mỗi lần đổi để React thấy khác tham chiếu.
  const [batBuoc, setBatBuoc] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  const dangKy = useCallback((blockId: string, daTraLoi: boolean) => {
    setBatBuoc((m) => new Map(m).set(blockId, daTraLoi))
    return () => setBatBuoc((m) => { if (!m.has(blockId)) return m; const n = new Map(m); n.delete(blockId); return n })
  }, [])
  // Chỉ để hiển thị — KHÔNG chặn gửi (server là nguồn sự thật).
  const tienDo = useMemo(
    () => ({ tong: batBuoc.size, da: [...batBuoc.values()].filter(Boolean).length }),
    [batBuoc],
  )
  const dien = useMemo<CheDoDien>(
    () => ({ traLoi: nhap.traLoi, dat, loiBlockId: loiBlockIds[0] ?? null, loiBlockIds, dangKy }),
    [nhap.traLoi, dat, loiBlockIds, dangKy],
  )

  const gui = async () => {
    setLoi(null)
    if (nguoiNop === null && canDanhTinh && (nhap.ten.trim() === '' || !EMAIL_RE.test(nhap.email.trim()))) {
      setLoi(t('congKhai.form.thieuDanhTinhClient'))
      return
    }
    setTrangThai({ kind: 'dang-gui' })
    const kq = await nopForm(slug, nhap)
    switch (kq.kind) {
      case 'xong':
        xoaNhap(slug)
        setLoiBlockId(null)
        setTrangThai({ kind: 'xong' })
        return
      case 'da-nop':
        // Cùng nếp 'xong': nháp không còn giá trị — server đã có phản hồi của người này.
        xoaNhap(slug)
        setLoiBlockId(null)
        setTrangThai({ kind: 'da-nop' })
        return
      case 'da-dong':
        // Viền đỏ của lượt trước không được sống sót qua trạng thái không còn nút gửi.
        setLoiBlockId(null)
        setTrangThai({ kind: 'dong' })
        return
      case 'thieu-danh-tinh':
        // Server nói yêu cầu danh tính dù prop lúc mount là `false` — hiện
        // ngay ô Tên/Email thay vì chỉ báo lỗi suông không có đường sửa.
        setCanDanhTinh(true)
        setLoi(t('congKhai.form.canDanhTinh'))
        break
      case 'loi-cau':
        if (kq.ma === 'thieu-bat-buoc') {
          setLoi(kq.blockIds.length > 1
            ? t('congKhai.form.thieuBatBuocNhieu', { n: kq.blockIds.length })
            : t('congKhai.form.thieuBatBuoc'))
          setLoiBlockIds(kq.blockIds)
          if (kq.blockId !== null) cuonToiBlock(kq.blockId)
          break
        }
        if (kq.ma === 'cau-hoi-la' && kq.blockId !== null) {
          // Chủ đã xoá câu đó sau khi khách lưu nháp: gỡ key mồ côi khỏi nháp
          // (và localStorage qua effect) — không thì khách kẹt vĩnh viễn, không
          // có UI nào xoá được nó.
          const blockId = kq.blockId
          setNhap((n) => {
            const { [blockId]: _bo, ...conLai } = n.traLoi
            void _bo
            return { ...n, traLoi: conLai }
          })
          setLoi(t('congKhai.form.cauHoiLa'))
          break
        }
        setLoi(t('congKhai.form.traLoiKhongHopLe'))
        setLoiBlockId(kq.blockId)
        if (kq.blockId !== null) cuonToiBlock(kq.blockId)
        break
      case 'qua-lon':
        setLoi(t('congKhai.form.quaLon'))
        break
      case 'qua-tai':
        setLoi(t('congKhai.form.quaTai'))
        break
      case 'qua-tran':
        // `message` của server chỉ có tiếng Anh: dựng câu từ catalog theo mã để đúng ngôn ngữ người xem.
        setLoi(t('loiServer.qua-tran'))
        break
      case 'khong-ton-tai':
        setLoiBlockId(null)
        setTrangThai({ kind: 'mat' })
        return
      // Hai ca đích danh: không "thử lại" — khách cần đăng nhập lại
      // (tab khác / F5) hoặc biết mình không còn được mời. Nút Gửi giữ để sau
      // khi đăng nhập lại bấm được ngay; nháp vẫn nằm trong localStorage.
      case 'can-dang-nhap':
        setLoi(nhapDaLuuRef.current ? t('congKhai.form.canDangNhapDaLuu') : t('congKhai.form.canDangNhapChuaLuu'))
        break
      case 'khong-duoc-moi':
        setLoi(t('congKhai.form.khongDuocMoi'))
        break
      case 'loi':
        setLoi(nhapDaLuuRef.current ? t('congKhai.form.loiMangDaLuu') : t('congKhai.form.loiMangChuaLuu'))
        break
      default: {
        // Exhaustive check: `KetQuaNop` thêm nhánh mới mà quên xử lý ở đây sẽ
        // đỏ ngay ở compile-time thay vì rơi im lặng qua nhánh 'dien' chung.
        const _x: never = kq
        return _x
      }
    }
    setTrangThai({ kind: 'dien' })
  }

  if (trangThai.kind === 'da-nop') {
    // Bọc `.form-dien` cùng lý do nhánh 'xong' (thẻ CSS `:has(> div > .form-dien)`).
    return (
      <div className="form-dien" data-testid="form-dien">
        <p className="form-dien-dong" data-testid="form-dien-da-nop" role="status">{t('congKhai.form.daNop')}</p>
      </div>
    )
  }

  if (trangThai.kind === 'xong') {
    // BỌC trong `.form-dien`: thẻ CSS dùng `:has(> div > .form-dien)` để ẩn
    // tiêu đề/nút mở form gốc — thiếu lớp này, thẻ "hết khớp" ngay sau khi gửi
    // và tiêu đề/nút ↗ hiện lại đè lên màn cảm ơn.
    return (
      <div className="form-dien" data-testid="form-dien">
        <div className="form-dien-cam-on" data-testid="form-dien-cam-on" role="status">
          <h2>{t('congKhai.form.camOn')}</h2>
          <button
            type="button"
            className="form-dien-nut is-phu"
            onClick={() => { setNhap(NHAP_RONG); setTrangThai({ kind: 'dien' }) }}
          >
            {t('congKhai.form.guiKhac')}
          </button>
        </div>
      </div>
    )
  }

  // `dong` (chủ đóng nhận) và `mat` (404 vĩnh viễn) đều khoá form giống nhau:
  // ẩn ô danh tính và nút gửi — khác nhau ở mỗi banner.
  const khoa = trangThai.kind === 'dong' || trangThai.kind === 'mat'

  return (
    <CheDoDienContext.Provider value={dien}>
      <div className="form-dien" data-testid="form-dien">
        {trangThai.kind === 'dong' && (
          <p className="form-dien-dong" data-testid="form-dien-dong" role="status">
            {t('congKhai.form.dong')}
          </p>
        )}
        {trangThai.kind === 'mat' && (
          <p className="form-dien-dong" data-testid="form-dien-mat" role="status">
            {t('congKhai.form.mat')}
          </p>
        )}
        {nguoiNop !== null && !khoa && (
          <p className="form-dien-nguoi-nop" data-testid="form-dien-nguoi-nop">
            {t('congKhai.form.nopVoiTuCach')} <strong>{nguoiNop.email}</strong>
          </p>
        )}
        {nguoiNop === null && canDanhTinh && !khoa && (
          <div className="form-dien-danh-tinh">
            <label className="form-dien-truong">
              <span>{t('congKhai.form.tenCuaBan')}</span>
              <input
                required
                value={nhap.ten}
                // KHÔNG đọc `e.currentTarget` BÊN TRONG updater: React có thể hoãn
                // rồi chạy lại updater sau (StrictMode replay, hoặc còn việc chờ
                // xử lý trên fiber) — lúc đó sự kiện đã qua, `currentTarget` là
                // `null` và ném TypeError, kéo cả form sập vào error boundary.
                // Đọc giá trị NGAY ở handler, chỉ mang chuỗi vào updater.
                onChange={(e) => { const v = e.currentTarget.value; setNhap((n) => ({ ...n, ten: v })) }}
              />
            </label>
            <label className="form-dien-truong">
              <span>Email</span>
              <input
                required
                type="email"
                value={nhap.email}
                onChange={(e) => { const v = e.currentTarget.value; setNhap((n) => ({ ...n, email: v })) }}
              />
            </label>
          </div>
        )}
        {children}
        {!khoa && (
          <div className="form-dien-chan" data-testid="form-dien-chan">
            {loi !== null && <p className="form-dien-loi" role="alert">{loi}</p>}
            <div className="form-dien-chan-hang">
              {tienDo.tong > 0 && (
                <p className="form-dien-tien-do" data-testid="form-dien-tien-do" aria-live="polite">
                  <span className="form-dien-tien-do-thanh" aria-hidden="true">
                    <span style={{ width: `${Math.round((tienDo.da / tienDo.tong) * 100)}%` }} />
                  </span>
                  {t('congKhai.form.tienDo', { da: tienDo.da, tong: tienDo.tong })}
                </p>
              )}
              <button
                type="button"
                className="form-dien-nut"
                disabled={trangThai.kind === 'dang-gui'}
                onClick={() => { void gui() }}
              >
                {trangThai.kind === 'dang-gui' ? t('congKhai.form.dangGui') : t('congKhai.form.gui')}
              </button>
            </div>
          </div>
        )}
      </div>
    </CheDoDienContext.Provider>
  )
}
