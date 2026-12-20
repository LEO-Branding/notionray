import { describe, expect, it } from 'vitest';
import { SUPPORTED_CODE_LANGUAGES } from './codeLanguages';
import {
  CSS_VARIABLES_THEME,
  GRAMMAR_LOADER_IDS,
  createCodeBlockHighlighter,
} from './codeBlockHighlighter';

describe('bản đồ grammar khớp danh sách ngôn ngữ', () => {
  it('mỗi ngôn ngữ (trừ "text") có đúng một loader grammar, không thừa không thiếu', () => {
    // Lệch hai bên là lỗi IM LẶNG tệ nhất của tính năng này: ngôn ngữ vẫn hiện
    // trong <select>, người dùng vẫn chọn được, chỉ là không bao giờ được tô màu
    // — không lỗi, không cảnh báo. Chốt cả hai chiều: thiếu loader (chọn được mà
    // không tô) lẫn thừa loader (chunk grammar tải về cho ngôn ngữ không ai chọn
    // được).
    //
    // 'text' CỐ Ý không có loader: `lazyShikiPlugin` của BlockNote trả sớm `[]`
    // cho text/none/plaintext/txt trước khi hỏi grammar.
    const expected = Object.keys(SUPPORTED_CODE_LANGUAGES).filter((id) => id !== 'text');

    expect([...GRAMMAR_LOADER_IDS].sort()).toEqual([...expected].sort());
  });

  it('không nhận nhãn fence custom mermaid/chart làm ngôn ngữ code', () => {
    // Export/import markdown dựa vào việc hai nhãn này rơi vào nhánh "giữ nguyên văn" của
    // `getLanguageId`. Shiki CÓ grammar mermaid, nên thêm nhầm là chuyện dễ xảy
    // ra và hậu quả (mất block Mermaid thật) không lộ ra ở đâu khác.
    expect(Object.keys(SUPPORTED_CODE_LANGUAGES)).not.toContain('mermaid');
    expect(Object.keys(SUPPORTED_CODE_LANGUAGES)).not.toContain('chart');
    expect(GRAMMAR_LOADER_IDS).not.toContain('mermaid');
  });
});

describe('highlighter thật', () => {
  it('tô màu PowerShell và phát màu dưới dạng biến CSS, không phải mã hex', async () => {
    // Bài test QUAN TRỌNG NHẤT của tính năng. Nó chứng minh ba thứ cùng lúc, mỗi
    // thứ đều là một giả định có thể sai:
    //  1. `createBundledHighlighter` + engine JavaScript + grammar precompiled
    //     thật sự chạy được (không cần WASM Oniguruma).
    //  2. `loadLanguage('powershell')` giải được qua bản đồ loader động — đúng
    //     đường mà BlockNote gọi khi gặp code block PowerShell.
    //  3. `createCssVariablesTheme` khiến màu token ra `var(--shiki-token-*)`.
    //     ĐÂY là mắt xích khiến sáng/tối hoạt động; nếu nó hỏng thì màu là hex
    //     chết và chế độ tối sẽ là chữ tối trên nền tối — một lỗi CHỈ nhìn thấy
    //     bằng mắt, không test nào khác bắt được.
    const highlighter = await createCodeBlockHighlighter();
    await highlighter.loadLanguage('powershell');

    const { tokens } = highlighter.codeToTokens('Unlock-ADAccount -Identity "leo"', {
      lang: 'powershell',
      theme: CSS_VARIABLES_THEME,
    });

    const colors = tokens.flat().map((token) => token.color ?? '');
    expect(colors.length).toBeGreaterThan(1);
    // Mọi màu phát ra phải là biến CSS. `toSatisfy` từng phần tử để khi đỏ thì
    // thấy đúng giá trị lạ thay vì chỉ "mảng không khớp".
    for (const color of colors) {
      expect(color, `màu token "${color}" phải là biến CSS`).toMatch(/^var\(--shiki-/);
    }
    // Và phải có ÍT NHẤT hai loại token khác nhau — nếu grammar không nạp được,
    // Shiki vẫn trả về một token duy nhất màu foreground, và vòng lặp trên vẫn
    // xanh một cách vô nghĩa.
    expect(new Set(colors).size).toBeGreaterThan(1);
  });

  it('ngôn ngữ chưa nạp thì nạp được theo yêu cầu (đường BlockNote dùng)', async () => {
    // BlockNote gọi `loadLanguage(id)` bằng CHUỖI khi một ngôn ngữ lần đầu xuất
    // hiện. Với bundled highlighter, chuỗi chỉ giải được nếu id nằm trong bản đồ
    // loader — nên đây là phép thử trực tiếp cho cơ chế lazy per-language.
    const highlighter = await createCodeBlockHighlighter();
    expect(highlighter.getLoadedLanguages()).not.toContain('go');

    await highlighter.loadLanguage('go');

    expect(highlighter.getLoadedLanguages()).toContain('go');
  });
});
