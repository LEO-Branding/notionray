import type { Block } from '../blocknote/schema';

export type { Block };

export interface Page {
  id: string;
  title: string;
  /** Trang cha trong cây (Phase 7) — thiếu = trang gốc. Khi import, id luôn
   * được cấp mới nên giá trị này phải remap old→new (xem importIntoWorkspace). */
  parentId?: string;
  /** Emoji đại diện (Phase 7) — thiếu = không icon. */
  icon?: string;
  /** Nhóm (category, tab sidebar) — CHỈ có nghĩa với trang gốc; con kế thừa
   * từ gốc nhánh. Khi import, id nhóm được cấp mới nên giá trị này phải remap
   * old→new (xem importIntoWorkspace). */
  categoryId?: string;
  /** Kiểu trình bày khi xem qua link công khai. Thiếu = 'note'. Đi qua
   * đường export/import để nhập lại backup không mất kiểu trình bày. */
  layout?: 'note' | 'doc';
  /** Màu chủ đạo '#rrggbb' của kiểu tài liệu. Thiếu = navy mặc định. */
  accent?: string;
  /** Luật tô màu + danh sách lựa chọn theo tên cột, chuỗi JSON thô —
   * xem `parseCauHinhCot`/`setCauHinhCot`. Thiếu = không luật nào. Đi qua
   * đường export/import cùng khuôn layout/accent để nhập lại backup không
   * mất luật. */
  cauHinhCot?: string;
  /** Trạng thái luồng bài blog. Thiếu = trang thường,
   * ngoài luồng. Đi qua đường export/import cùng khuôn layout/accent để nhập
   * lại backup không mất trạng thái. Union CHÉP TAY từ `TrangThaiBai` trong
   * `src/collab/baiBlog.ts`, KHÔNG import: cùng lý do `layout` ngay trên dùng
   * literal — file này nằm trên đồ thị import của entry công khai
   * (src/public/main-public.tsx qua Page/Block), và gate `publicBundleIsolation`
   * cấm bundle đó chạm `collab/**` (quét tầng NGUỒN, `import type` vẫn tính).
   * Đổi danh sách trạng thái ở baiBlog.ts PHẢI sửa cả đây — `tsc` CÓ bắt, nhưng
   * ngầm: `buildExportState` push vào `Page[]` và `migratePage` khai kiểu trả về
   * `Page`, nên union thiếu một giá trị là lỗi biên dịch tại đúng hai chỗ đó (đo
   * bằng đột biến: bỏ `'dang_dang'` → 2 lỗi TS2345/TS2322; đổi kiểu hoặc bỏ
   * `dichPhatHanh`/`ghiChuPhatHanh` dưới đây cũng đỏ). Thứ DUY NHẤT giết gate là
   * thêm `as Page` ở hai chỗ ấy — đừng thêm, và đừng dựng gate runtime thay thế. */
  trangThaiBai?: 'y_tuong' | 'dang_viet' | 'san_sang' | 'dang_dang' | 'da_dang' | 'loi_dang' | 'go_dang' | 'da_go';
  /** Khối SEO, chuỗi JSON thô — cùng khuôn `cauHinhCot` để đường file chỉ có
   * một hình dạng. Đọc/ghi qua `parseSeoBai`/`serializeSeoBai` (src/collab/baiBlog.ts),
   * KHÔNG parse tay tại chỗ dùng. Thiếu = không có khối SEO. */
  seo?: string;
  /** Tên các web đích — mảng chuỗi THUẦN (không JSON-string hoá
   * như `seo`: danh sách phẳng, không có cấu trúc). Đọc qua
   * `chuanHoaDichPhatHanh` (src/collab/baiBlog.ts). Thiếu = đích mặc định. */
  dichPhatHanh?: string[];
  /** Ghi chú kết quả phát hành do dispatcher ghi — chỉ hiển thị. */
  ghiChuPhatHanh?: string;
  /** Giờ hẹn đăng, ISO 8601 UTC đuôi `Z`. Đọc qua `laHenDang` (workspace.ts). */
  henDang?: string;
  /** Ngôn ngữ bản gốc; thiếu = 'vi'. */
  ngonNguGoc?: 'vi' | 'en';
  /** Tóm tắt một câu cho index của agent. Đọc qua
   * `chuanHoaTomTat` (src/collab/tomTat.ts). Thiếu = chưa có tóm tắt. */
  tomTat?: string;
  /** Nhãn tự do của trang — mảng chuỗi THUẦN như
   * `dichPhatHanh`. Đọc qua `chuanHoaNhan` (src/collab/nhan.ts). Thiếu = không nhãn.
   * Cùng gate ngầm với `dichPhatHanh` ở trên: `buildExportState` push vào
   * `Page[]` không cast, nên đổi kiểu ở `PageMeta.nhan` mà quên đây là tsc đỏ. */
  nhan?: string[];
  blocks: Block[];
}
