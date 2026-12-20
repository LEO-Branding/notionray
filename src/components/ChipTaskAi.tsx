// src/components/ChipTaskAi.tsx
//
// Chip "⏳ Agent đang viết…" / "⚠️ Agent lỗi" trên header trang blog, chỉ là MẮT NHÌN: nội dung vẫn về qua CRDT,
// chip không phải đường dữ liệu. Poll CHỈ khi có task sống — hết task sống thì
// dừng, `lamMoi` đổi (Main tăng sau khi gửi task) thì đọc lại ngay.
// `layTasks` TIÊM VÀO (Main truyền `layTasksTrang`) để test không cần mock fetch.
import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../i18n/dich'
import { tomTatTask, type TaskTrang } from '../ai/taskTrang'

const MAC_DINH_INTERVAL_MS = 10_000

/** Số lượt đọc hỏng LIÊN TIẾP trước khi bỏ cuộc — cùng con số và cùng lý do
 *  với `TRAN_HONG_LIEN_TIEP` của `theoDoiTaskAi` (taskApi.ts). Không có trần
 *  này thì mọi lượt hỏng giữ nguyên state cũ, `coTaskSong` mãi `true`, và chip
 *  đứng mãi ở "đang viết…" dù task đã `loi` từ lâu trong DB (ca thật hay gặp:
 *  tắt Đồng bộ = THU HỒI khoá → 401 mãi mãi) — vừa nói dối vừa gõ mạng vô hạn. */
const TRAN_HONG_LIEN_TIEP = 10

interface ChipTaskAiProps {
  pageId: string
  layTasks: (pageId: string) => Promise<TaskTrang[]>
  /** Đổi giá trị = đọc lại ngay (Main tăng sau mỗi lần gửi task). */
  lamMoi: number
  intervalMs?: number
}

function ChipTaskAi({ pageId, layTasks, lamMoi, intervalMs = MAC_DINH_INTERVAL_MS }: ChipTaskAiProps) {
  const [tasks, setTasks] = useState<readonly TaskTrang[]>([])
  const [anIds, setAnIds] = useState<ReadonlySet<string>>(() => new Set())
  const [matKetNoi, setMatKetNoi] = useState(false)
  const soHongRef = useRef(0)
  const tomTat = tomTatTask(tasks, anIds)
  const coTaskSong = tomTat?.loai === 'dang_chay'

  // Một lượt THÀNH CÔNG xoá sổ chuỗi hỏng: trần đếm hỏng LIÊN TIẾP, mạng chập
  // một nhịp rồi khỏi không được cộng dồn qua cả phiên.
  const ghiNhanXong = useCallback((ds: TaskTrang[]) => {
    soHongRef.current = 0
    setTasks(ds)
  }, [])
  // Lỗi mạng/khoá: KHÔNG toast (một toast mỗi 10 giây là spam, và chip không
  // phải kênh báo lỗi) — nhưng có đếm, và chạm trần thì đổi mặt chip.
  const ghiNhanHong = useCallback(() => {
    soHongRef.current += 1
    if (soHongRef.current >= TRAN_HONG_LIEN_TIEP) setMatKetNoi(true)
  }, [])

  // HAI effect tách biệt: gộp làm một với `coTaskSong` trong deps thì
  // mỗi lần cờ đó lật (false→true khi lượt đầu thấy task sống, true→false khi
  // task xong) effect chạy lại và fetch THÊM một lượt ngoài lịch — số lượt gọi
  // không còn dự đoán được, test đếm lượt cũng vô nghĩa.
  // Effect 1: đọc ngay khi đổi trang / Main báo làm mới. Cũng là đường PHỤC
  // HỒI sau khi đã bỏ cuộc — đổi trang hoặc gửi task mới thì thử lại từ đầu.
  useEffect(() => {
    let daThao = false
    soHongRef.current = 0
    setMatKetNoi(false)
    layTasks(pageId).then(
      (ds) => { if (!daThao) ghiNhanXong(ds) },
      () => { if (!daThao) ghiNhanHong() },
    )
    return () => { daThao = true }
  }, [pageId, lamMoi, layTasks, ghiNhanXong, ghiNhanHong])

  // Effect 2: poll CHỈ khi có task sống, KHÔNG fetch ở đầu (effect 1 đã làm).
  // `matKetNoi` trong deps chỉ dựng lại/dọn interval, không sinh lượt fetch
  // ngoài lịch (khác `coTaskSong` — xem ghi chú ở trên).
  useEffect(() => {
    if (!coTaskSong || matKetNoi) return
    let daThao = false
    const handle = setInterval(() => {
      layTasks(pageId).then(
        (ds) => { if (!daThao) ghiNhanXong(ds) },
        () => { if (!daThao) ghiNhanHong() },
      )
    }, intervalMs)
    return () => {
      daThao = true
      clearInterval(handle)
    }
  }, [pageId, coTaskSong, matKetNoi, intervalMs, layTasks, ghiNhanXong, ghiNhanHong])

  // Trước `tomTat`: khi đã bỏ cuộc thì thứ đang cầm là state CŨ, nói "đang
  // viết…" theo nó là nói dối. Thà nói không biết.
  if (matKetNoi) {
    return (
      <span className="chip-task-ai" data-loai="mat-ket-noi" data-testid="chip-task-ai" role="status">
        {t('khung.ai.chip.matKetNoi')}
      </span>
    )
  }
  if (tomTat === null) return null
  if (tomTat.loai === 'dang_chay') {
    return (
      <span className="chip-task-ai" data-loai="dang_chay" data-testid="chip-task-ai" role="status">
        {t('khung.ai.chip.dangViet')}
      </span>
    )
  }
  return (
    <span className="chip-task-ai" data-loai="loi" data-testid="chip-task-ai" role="status">
      {t('khung.ai.chip.loi', { loi: tomTat.thongBao })}
      <button
        type="button"
        className="chip-task-ai__an"
        data-testid="chip-task-ai-an"
        aria-label={t('khung.ai.chip.an')}
        onClick={() => setAnIds((cu) => new Set([...cu, tomTat.id]))}
      >
        ×
      </button>
    </span>
  )
}

export default ChipTaskAi
