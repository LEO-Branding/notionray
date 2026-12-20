import { en, vi } from '@blocknote/core/locales';
import type { NgonNgu } from '../i18n/kieu';
import type { Dictionary } from '@blocknote/core';
import {
  locales as multiColumnLocales,
  type MultiColumnDictionary,
} from '@blocknote/xl-multi-column';

// ---------------------------------------------------------------------------
// Dictionary theo ngôn ngữ giao diện cho editor (en | vi).
//
// Yêu cầu: toàn bộ UI slash menu, Block Type Select, side menu, placeholder có
// bản tiếng Việt — trong đó có slash menu tiếng Việt.
//
// Nguồn: `@blocknote/core/locales` export sẵn locale `vi`
// (`node_modules/@blocknote/core/types/src/i18n/locales/vi.d.ts`:
// `export declare const vi: Dictionary`). Đường import phải là subpath
// `@blocknote/core/locales` — `package.json` của thư viện KHÔNG re-export các
// locale từ entry gốc `@blocknote/core` (entry đó chỉ export `./i18n/dictionary.js`,
// tức riêng KIỂU `Dictionary`, không kèm bản dịch nào).
//
// ĐỔI TÊN KHI IMPORT là bắt buộc trên thực tế: `vi` trùng tên với `vi` của
// vitest, mà mọi file test chạm tới nhãn UI đều phải import cả hai.
//
// PHẠM VI PHỦ ĐÃ ĐO (so từng key `vi` với `en` ở 0.52.1, không suy đoán):
// locale `vi` KHÔNG thiếu key nào so với `en`, và phủ đủ slash_menu,
// placeholders, side_menu, drag_handle, table_handle, suggestion_menu,
// color_picker, formatting_toolbar, file_panel, link_toolbar, file_blocks,
// toggle_blocks, comments, suggestion_changes, generic.
//
// Những giá trị TRÙNG NGUYÊN VĂN với `en` và CỐ Ý không đụng tới:
// - `slash_menu.video.title = "Video"` — tiếng Việt cũng dùng đúng từ này.
// - `formatting_toolbar.*.secondary_tooltip` ("Mod+B", "Tab", "Shift+Tab"...)
//   và `generic.ctrl_shortcut = "Ctrl"` — đây là TÊN PHÍM, dịch ra là sai.
// ---------------------------------------------------------------------------

// KHÔNG override key nào — và đây là quyết định ĐÃ ĐO, không phải bỏ sót.
//
// Bản nháp trước của file này có override `formatting_toolbar.code.tooltip = 'Mã'`
// vì upstream để nguyên chữ "Code" tiếng Anh ở key đó. Đo lại thì key ấy KHÔNG
// BAO GIỜ hiển thị trong app này:
//   - Chuỗi đó chỉ có duy nhất một nơi đọc: `BasicTextStyleButton`
//     (@blocknote/react) với `dict.formatting_toolbar[basicTextStyle].tooltip`.
//   - Nhưng `getFormattingToolbarItems` của 0.52.1 chỉ dựng 4 nút style:
//     bold / italic / underline / strike — KHÔNG có `basicTextStyle={"code"}`.
//     ("code" chỉ tồn tại trong union kiểu `BasicTextStyle`, không có instance nào.)
//   - `Editor.tsx` CÓ một `<FormattingToolbar>` tuỳ biến (thêm nút "AI"), nhưng
//     nó dựng tập nút bằng chính `getFormattingToolbarItems()` rồi chỉ NỐI THÊM
//     `<NutAiSua/>` — không tự liệt kê tay nút style nào, nên vẫn không có
//     đường nào dựng nút "code". Thêm nút tuỳ biến mới vào toolbar đó thì phải
//     đọc lại đoạn này trước.
//   - ĐÃ ĐO trên `<App/>` thật: bôi đen văn bản rồi liệt kê nút của
//     `.bn-formatting-toolbar` cho 12 nút (Block Type Select + bold/italic/
//     underline/strike + 3 nút căn lề + colors + link + …), trong đó tập nút
//     style CƠ BẢN đúng bằng 4 mục bold/italic/underline/strike và KHÔNG có nút
//     nào `data-test="code"`.
//
// Giữ một override cho chuỗi không bao giờ render ra màn hình là config chết:
// không test nào phủ được nó bằng hành vi, và nó sẽ âm thầm rot. Sự thật đo được
// ở trên được GHIM bằng test `[characterization]` trong `src/finalRegression.test.tsx`
// ("formatting toolbar … KHÔNG có nút style 'code'"): ngày BlockNote thêm nút đó,
// test sẽ đỏ và người sửa sẽ biết phải cân nhắc lại bản dịch — thay vì để một
// dòng override nằm đây đoán trước tương lai.

/**
 * Dictionary truyền cho `useCreateBlockNote` trong `src/components/Editor.tsx`.
 *
 * Nguyên văn locale `vi` của thư viện, không thêm bớt: bản dịch upstream là nguồn
 * chân lý, tự chế lại sẽ phân mảnh và rot khi nâng version.
 *
 * Test đối chiếu nhãn PHẢI đọc từ hằng này thay vì hardcode chuỗi, để khi
 * upstream sửa bản dịch thì test đi theo chứ không đỏ oan.
 *
 * `multi_column` là key NẰM NGOÀI kiểu `Dictionary` của core — gói
 * `@blocknote/xl-multi-column` tự đọc nó qua `getMultiColumnDictionary(editor)`,
 * và hàm đó **NÉM** `Error("Multi-column dictionary not found")` khi key vắng
 * mặt, không phải im lặng trả về chuỗi thiếu. Đường duy nhất tới nó là
 * `getMultiColumnSlashMenuItems`, tức triệu chứng sẽ là MỞ SLASH MENU LÀ SẬP
 * EDITOR — không phải một mục menu thiếu chữ.
 *
 * Gói ship sẵn locale `vi` nên không phải tự dịch. Các editor headless
 * (`markdownImport`/`markdownExport`/`conversion`) KHÔNG cần key này: chúng không
 * dựng slash menu nên không chạm tới hàm trên.
 */
type TuDien = Dictionary & { multi_column: MultiColumnDictionary };

const enDictionary: TuDien = { ...en, multi_column: multiColumnLocales.en };

export const viDictionary: TuDien = { ...vi, multi_column: multiColumnLocales.vi };

export function layTuDien(lang: NgonNgu): TuDien {
  return lang === 'en' ? enDictionary : viDictionary;
}
