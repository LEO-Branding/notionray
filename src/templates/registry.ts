import type { PartialBlock } from '../blocknote/schema'
import type { Page } from '../models/types'
import { buildKienTruc } from './kienTruc'
import { buildBaoGia } from './baoGia'
import { buildTienDo } from './tienDo'
import { buildDacTaTinhNang } from './dacTaTinhNang'
import { buildLearn } from './learn'
import { buildKhoPrompt } from './khoPrompt'
import { t } from '../i18n/dich'

export interface TemplateDef {
  id: string
  name: string
  description: string
  /** Emoji, dùng làm icon trang khi tạo trang mới từ mẫu. */
  icon: string
  /**
   * Kiểu trình bày đặt cho trang MỚI tạo từ mẫu này.
   *
   * Chỉ áp cho đường TẠO TRANG. Hai đường chèn-vào-trang-đang-có (slash menu
   * "Mẫu tài liệu" và nút chèn trong editor) cố ý KHÔNG đụng tới: trang đó đã
   * là của người dùng, đổi cách nó hiện ra với khách phải là thao tác họ tự
   * bấm trong bảng chia sẻ.
   *
   * Kiểu lấy từ `models/types` chứ KHÔNG phải `PageLayout` của
   * `collab/workspace`, dù hai chỗ khai cùng một union: `registry.ts` nằm trên
   * đồ thị import của entry công khai (Editor → slashMenuItems → registry), và
   * `publicBundleIsolation.test.ts` quét ở tầng NGUỒN nên nó không phân biệt
   * `import type` với import giá trị. Một `import type` từ `collab/` là đủ làm
   * gate đó đỏ.
   */
  layout?: NonNullable<Page['layout']>
  /** Nhãn gắn cho trang MỚI tạo từ mẫu; cùng phạm vi với `layout` (chỉ đường tạo trang). */
  nhan?: readonly string[]
  /**
   * Dựng nội dung MỚI mỗi lần gọi.
   *
   * Là HÀM chứ không phải hằng: hai lần chèn cùng một template phải cho hai cây
   * block độc lập. Dùng chung tham chiếu thì sửa bảng ở trang này sẽ đổi luôn
   * trang kia — lỗi im lặng và rất khó lần ra.
   */
  build(): PartialBlock[]
}

// `name` và `description` là getter: registry được import tĩnh trước khi catalog nạp xong, nên
// chữ chỉ được tra lúc có người đọc, theo ngôn ngữ UI lúc đó.
export const TEMPLATES: readonly TemplateDef[] = [
  {
    id: 'kien-truc',
    get name() {
      return t('editor.mau.kienTruc.ten')
    },
    get description() {
      return t('editor.mau.kienTruc.moTa')
    },
    icon: '🧭',
    layout: 'doc',
    build: buildKienTruc,
  },
  {
    id: 'bao-gia',
    get name() {
      return t('editor.mau.baoGia.ten')
    },
    get description() {
      return t('editor.mau.baoGia.moTa')
    },
    icon: '💰',
    layout: 'doc',
    build: buildBaoGia,
  },
  {
    id: 'tien-do',
    get name() {
      return t('editor.mau.tienDo.ten')
    },
    get description() {
      return t('editor.mau.tienDo.moTa')
    },
    icon: '📈',
    layout: 'doc',
    build: buildTienDo,
  },
  {
    id: 'dac-ta-tinh-nang',
    get name() {
      return t('editor.mau.dacTa.ten')
    },
    get description() {
      return t('editor.mau.dacTa.moTa')
    },
    icon: '📐',
    layout: 'doc',
    build: buildDacTaTinhNang,
  },
  {
    id: 'learn',
    get name() {
      return t('editor.mau.learn.ten')
    },
    get description() {
      return t('editor.mau.learn.moTa')
    },
    icon: '🎧',
    layout: 'doc',
    // /dubbing ("Video gần đây", "Video của tôi") liệt kê trang theo nhãn này.
    nhan: ['learn'],
    build: buildLearn,
  },
  {
    id: 'kho-prompt',
    get name() {
      return t('editor.mau.khoPrompt.ten')
    },
    get description() {
      return t('editor.mau.khoPrompt.moTa')
    },
    icon: '✨',
    layout: 'doc',
    build: buildKhoPrompt,
  },
]

export function getTemplate(id: string): TemplateDef | undefined {
  return TEMPLATES.find((template) => template.id === id)
}
