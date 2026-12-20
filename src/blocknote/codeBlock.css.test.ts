import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss, { type Declaration, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CSS_PATH = path.join(DIR, 'codeBlock.css');
const EDITOR_PATH = path.join(DIR, '..', 'components', 'Editor.tsx');

function read(filePath: string): string {
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
}

interface CssRule {
  selector: string;
  props: string[];
  /** Giá trị theo tên prop — cho những chỗ mà CÓ KHAI thôi chưa đủ, phải đúng giá trị. */
  decls: Record<string, string>;
  /** At-rule bọc ngoài, từ trong ra ngoài. Rỗng = áp dụng vô điều kiện. */
  atRules: string[];
}

function collectRules(css: string): CssRule[] {
  const rules: CssRule[] = [];
  postcss.parse(css).walkRules((rule: Rule) => {
    const atRules: string[] = [];
    for (let node = rule.parent; node && node.type !== 'root'; node = node.parent) {
      if (node.type === 'atrule') {
        const atRule = node as unknown as { name: string; params: string };
        atRules.push(`@${atRule.name} ${atRule.params}`.trim());
      }
    }
    const declarations = rule.nodes.filter((node): node is Declaration => node.type === 'decl');
    rules.push({
      // Gộp khoảng trắng: selector dài được prettier ngắt dòng, nên chuỗi thô
      // chứa `\n` + thụt lề và mọi phép `includes` trên nó đều trượt.
      selector: rule.selector.replace(/\s+/g, ' ').trim(),
      props: declarations.map((decl) => decl.prop),
      decls: Object.fromEntries(
        // Khai trùng prop trong cùng rule thì bản SAU thắng, đúng như cascade.
        declarations.map((decl) => [decl.prop, decl.value.trim()]),
      ),
      atRules,
    });
  });
  return rules;
}

const rules = collectRules(read(CSS_PATH));

describe('codeBlock.css — palette tô màu cú pháp', () => {
  // Màu token do `createCssVariablesTheme` (Shiki) đọc qua đúng các biến này;
  // thiếu một biến ở nhánh tối thì loại token đó giữ nguyên màu của nhánh sáng —
  // chữ tối trên nền tối, lỗi CHỈ nhìn thấy bằng mắt và chỉ ở một chế độ.
  //
  // Chốt theo TẬP KHOÁ chứ không theo giá trị: giá trị màu là quyết định thẩm mỹ,
  // được phép đổi; còn "khai ở :root thì phải khai lại ở cả ba khối theme" là bất
  // biến cấu trúc.
  const shikiVarsIn = (predicate: (rule: CssRule) => boolean) =>
    new Set(
      rules
        .filter(predicate)
        .flatMap((rule) => rule.props)
        .filter((prop) => prop.startsWith('--shiki-')),
    );

  const root = shikiVarsIn((r) => r.selector === ':root' && r.atRules.length === 0);
  const media = shikiVarsIn(
    (r) => r.selector === ':root' && r.atRules.includes('@media (prefers-color-scheme: dark)'),
  );
  const dark = shikiVarsIn((r) => r.selector === ":root[data-theme='dark']");
  const light = shikiVarsIn((r) => r.selector === ":root[data-theme='light']");

  it(':root khai palette --shiki-*', () => {
    expect(root.size).toBeGreaterThan(0);
  });

  it('ba khối theme phủ y hệt nhau — không biến nào kẹt một tông', () => {
    // Chúng là tập CON của `:root` một cách có chủ đích: `--shiki-foreground` và
    // `--shiki-token-parameter` đã trỏ `var(--text)`, `--shiki-background` vốn
    // không phụ thuộc theme, nên không cần khai lại.
    expect([...media].sort()).toEqual([...dark].sort());
    expect([...light].sort()).toEqual([...dark].sort());
    for (const prop of dark) {
      expect([...root], `${prop} khai ở nhánh tối nhưng thiếu ở :root`).toContain(prop);
    }
  });
});

describe('codeBlock.css — thanh công cụ và bộ chọn ngôn ngữ', () => {
  const popoverRules = rules.filter((rule) => rule.selector.includes('.code-lang-'));

  it('popover KHÔNG được lồng dưới .bn-root — nó sống ở document.body', () => {
    // Bất biến QUAN TRỌNG NHẤT của khối này, và là kiểu hỏng không có triệu
    // chứng nào ngoài "menu trông như HTML trần": `codeBlockToolbar.ts` gắn
    // popover vào `document.body` (để ProseMirror không quan sát mutation của nó
    // và không tranh phím với ô tìm kiếm), nên MỌI selector `.bn-root ...` sẽ
    // không khớp gì cả. Thêm tiền tố `.bn-root` là phản xạ rất tự nhiên khi đọc
    // các file CSS khác của thư mục này — đó chính là lý do phải ghim.
    expect(popoverRules.length, 'phải có rule cho popover').toBeGreaterThan(0);
    for (const rule of popoverRules) {
      expect(
        rule.selector.includes('.bn-root'),
        `"${rule.selector.slice(0, 70)}" lồng dưới .bn-root nhưng popover không nằm trong editor`,
      ).toBe(false);
    }
  });

  it('rule bám vào DOM của BlockNote thì phải có .bn-root để thắng cascade', () => {
    // Mặt đối của ca trên. Phần bọc thanh công cụ (`> div`) VẪN là DOM của
    // BlockNote, mà BlockNote khai `.bn-block-content[data-content-type=codeBlock]
    // > div` (0,2,1) trong dist/style.css. Không có `.bn-root` phía trước thì
    // rule của ta hoà specificity và thua theo thứ tự nạp.
    const blocknoteRules = rules.filter((rule) =>
      rule.selector.includes("[data-content-type='codeBlock']"),
    );
    expect(blocknoteRules.length).toBeGreaterThan(0);
    for (const rule of blocknoteRules) {
      expect(rule.selector.startsWith('.bn-root'), `"${rule.selector}" thiếu .bn-root`).toBe(true);
    }
  });

  it('thiết bị cảm ứng vẫn thấy thanh công cụ', () => {
    // Thanh công cụ mờ đi khi không hover — trên máy có chuột thì đó là sự tiết
    // chế, trên điện thoại/tablet thì KHÔNG BAO GIỜ có hover, tức mất hẳn cả nút
    // đổi ngôn ngữ lẫn nút chép. Ghim lối thoát đó.
    const touchRule = rules.find(
      (rule) =>
        rule.selector === '.code-block-toolbar' && rule.atRules.includes('@media (hover: none)'),
    );
    expect(touchRule, 'thiếu @media (hover: none) cho .code-block-toolbar').toBeDefined();
    // Phải chốt GIÁ TRỊ, không phải chỉ "có khai opacity": khối này tồn tại đúng
    // để HUỶ nét mờ mặc định, nên `opacity: 0` viết vào đây vẫn thoả "có khai"
    // mà lại giấu thanh công cụ vĩnh viễn trên mọi thiết bị cảm ứng.
    expect(touchRule!.decls.opacity, 'thanh công cụ phải hiện rõ khi không có hover').toBe('1');
  });

  it('mỗi dòng có hai kết cấu chữ: tên hiển thị chữ thường, id chữ đơn cách', () => {
    // Signature của thiết kế này. Cột phải là id ngôn ngữ — đúng chuỗi gõ sau
    // ``` và cũng là chuỗi gõ vào ô tìm kiếm ngay trên. Cho hai cột cùng một
    // font là biến danh sách 61 mục thành một cột chữ đều tăm tắp.
    const fontOf = (selector: string) =>
      rules.find((rule) => rule.selector === selector)?.props.includes('font');
    expect(fontOf('.code-lang-option'), '.code-lang-option phải khai font').toBe(true);
    expect(fontOf('.code-lang-option-id'), '.code-lang-option-id phải khai font riêng').toBe(true);

    const css = read(CSS_PATH);
    const idRule = css.slice(css.indexOf('.code-lang-option-id'));
    expect(idRule.slice(0, idRule.indexOf('}'))).toContain('var(--mono)');
  });

  it('Editor nạp codeBlock.css SAU blocknote-overrides.css', () => {
    // Thứ tự cascade: cả hai cùng specificity với rule của BlockNote ở nhiều chỗ,
    // nên file đứng sau mới thắng. Ghim thứ tự import vì đảo hai dòng này là kiểu
    // hồi quy không có triệu chứng nào ngoài "giao diện tự nhiên sai".
    //
    // Tìm SPECIFIER CÓ NHÁY chứ không phải tên file trần — xem lý do đầy đủ ở gate
    // song sinh formula.css.test.ts. Tóm tắt: comment quanh các dòng import cũng
    // nhắc tên file, nên khớp chuỗi trần làm gate mù với hai kịch bản hỏng (bê cả
    // cụm comment + import lên trước overrides; xoá dòng import mà giữ comment).
    // Ở đây hôm nay chỉ MAY mà đúng vì chưa comment nào phía trên chứa literal
    // `codeBlock.css` — một câu comment mới là mù, không có gì cảnh báo.
    const editor = read(EDITOR_PATH);
    const overridesAt = editor.indexOf("'../blocknote/blocknote-overrides.css'");
    const codeBlockAt = editor.indexOf("'../blocknote/codeBlock.css'");

    expect(overridesAt, 'Editor.tsx phải import blocknote-overrides.css').toBeGreaterThan(-1);
    expect(codeBlockAt, 'Editor.tsx phải import codeBlock.css').toBeGreaterThan(-1);
    expect(codeBlockAt).toBeGreaterThan(overridesAt);
  });
});
