import { BlockNoteEditor, BlockNoteSchema, defaultBlockSpecs } from '@blocknote/core';
import type { Block, Page } from './types';

// Re-export để các lời gọi `createId` sẵn có trong app/test không phải đổi chỗ
// import. Bản thân hàm sống ở `utils/id.ts` vì tầng persistence cũng cần đúng
// nó — mỗi tầng có chuẩn riêng thì `factory.ts` thiếu fallback, và mở app qua
// LAN nút "+ Trang mới" im lặng không làm gì.
export { createId } from '../utils/id';
import { createId } from '../utils/id';

// Schema tối giản CỤC BỘ chỉ chứa block "paragraph" mặc định của BlockNote, dựng
// trực tiếp từ '@blocknote/core' — KHÔNG import schema đầy đủ của app ('../blocknote/schema')
// vì schema đó kéo theo MermaidBlockSpec.tsx/ChartBlockSpec.tsx, mà 2 file này gọi
// `mermaid.initialize()`/`ChartJS.register()` ở top-level ngay khi module load. Tầng
// model (factory.ts) chỉ cần shape mẫu của paragraph rỗng nên không cần và không nên
// kéo theo 2 thư viện runtime nặng (mermaid, chart.js) đó.
// Đã verify: shape paragraph rỗng sinh ra từ schema tối giản này giống hệt (trừ `id`)
// shape sinh ra từ schema đầy đủ của app.
const minimalSchema = BlockNoteSchema.create({
  blockSpecs: { paragraph: defaultBlockSpecs.paragraph },
});

// Dựng 1 BlockNoteEditor DÙNG CHUNG ở module scope (chỉ 1 lần khi module load) để lấy
// shape mẫu của block paragraph rỗng mặc định (editor mới luôn có sẵn đúng 1 paragraph
// rỗng). Tránh dựng editor mới mỗi lần gọi createPage() vì khá tốn hiệu năng.
const sampleEditor = BlockNoteEditor.create({ schema: minimalSchema });

// Cast `as Block`: `sampleEditor.document[0]` thuộc union hẹp hơn (chỉ paragraph) của
// `minimalSchema`, còn `Block` (re-export từ schema BlockNote thật của app, gồm cả
// mermaid/chart) là type đầy đủ dùng chung trong toàn bộ codebase. Cast an toàn vì đã
// verify shape thực tế của paragraph giống hệt giữa 2 schema.
const sampleDocumentBlock = sampleEditor.document[0] as Block | undefined;

// Type predicate (thay vì so sánh `.type` trực tiếp) để TypeScript thu hẹp
// `sampleDocumentBlock` đúng về nhánh 'paragraph' của union `Block`, tránh phải
// dùng `as` không kiểm tra khi đọc lại `props`/`content`/`children` bên dưới. Kiểm tra
// `undefined` trước để không crash (`Cannot read properties of undefined`) nếu tương
// lai BlockNote đổi default document thành rỗng.
function isParagraphBlock(
  block: Block | undefined,
): block is Extract<Block, { type: 'paragraph' }> {
  return block !== undefined && block.type === 'paragraph';
}

if (!isParagraphBlock(sampleDocumentBlock)) {
  throw new Error(
    `Expected the first default block of BlockNoteEditor to be 'paragraph', got '${sampleDocumentBlock?.type ?? 'undefined (empty document)'}'.`,
  );
}

// Alias BẮT BUỘC, không phải dòng thừa: TypeScript không giữ narrowing của một
// `const` module-scope vào trong thân `createEmptyParagraphBlock()` bên dưới (sẽ báo
// TS18048 'possibly undefined' + TS2339), nên cần gán lại sau khi đã narrow.
const sampleParagraphBlock = sampleDocumentBlock;

// Clone NÔNG (không deep clone) là ĐỦ để tách biệt hoàn toàn giữa các page/block sinh
// ra, vì: `props` của paragraph mặc định chỉ chứa giá trị nguyên thủy (string/boolean...,
// không có object/array lồng bên trong); còn `content`/`children` của một paragraph mới,
// rỗng luôn là mảng rỗng `[]` — không có phần tử con nào cần clone sâu hơn. Do đó copy
// nông (`{ ...obj }` / `[...arr]`) đã tạo ra 3 reference mới độc lập, không còn share
// với `sampleParagraphBlock` hay giữa các lần gọi khác nhau.
// Điều kiện này phụ thuộc việc `@blocknote/core` giữ `defaultProps` toàn giá trị nguyên
// thủy (hiện là 3 string: backgroundColor/textColor/textAlignment). Nếu upstream thêm
// prop dạng object/array thì phải chuyển sang deep clone — test "mutate block của page
// này không ảnh hưởng page tạo sau" trong factory.test.ts là chốt chặn cho đổi thay đó.
function createEmptyParagraphBlock(): Block {
  return {
    ...sampleParagraphBlock,
    id: createId(),
    props: { ...sampleParagraphBlock.props },
    content: [...sampleParagraphBlock.content],
    children: [...sampleParagraphBlock.children],
  };
}

export function createPage(title = 'Untitled'): Page {
  return { id: createId(), title, blocks: [createEmptyParagraphBlock()] };
}
