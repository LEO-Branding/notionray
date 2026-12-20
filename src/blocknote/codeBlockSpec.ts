import { createCodeBlockSpec, type CodeBlockOptions } from '@blocknote/core';
import { createCodeBlockToolbar } from './codeBlockToolbar';

/**
 * `createCodeBlockSpec` của BlockNote, được BỌC lại để thay `<select>` gốc bằng
 * thanh công cụ riêng (bộ chọn ngôn ngữ có ô tìm kiếm + nút chép mã).
 *
 * VÌ SAO BỌC CHỨ KHÔNG CHÉP LẠI SPEC: `createCodeBlockSpec` không chỉ có
 * `render` — nó còn mang `parse`, `parseContent`, `toExternalHTML`, plugin
 * highlight Shiki, input rule ```` ```<nhãn> ````, và 4 phím tắt (Enter thoát
 * khối, Tab thụt dòng, Delete xoá khối rỗng, Shift-Enter). Chép cả cụm đó vào
 * repo là nhận nuôi vĩnh viễn ~200 dòng của thư viện, mỗi lần nâng cấp phải
 * đối chiếu tay. Bọc thì chỉ nhận nuôi ĐÚNG một giả định: "render dựng một
 * `<select>` bên trong một `<div>`". Giả định đó được ghim bằng test — hỏng là
 * đỏ, không phải im lặng mất tính năng.
 *
 * CHỈ can thiệp khi `renderType === 'nodeView'` (tức DOM người dùng nhìn thấy).
 * Nhánh `'dom'` là thứ BlockNote dùng để sinh HTML nội bộ khi COPY block ra
 * clipboard — ở đó thanh công cụ là rác, và giữ nguyên `<select>` gốc nghĩa là
 * HTML nội bộ không đổi một byte nào so với trước.
 */
export function createEnhancedCodeBlockSpec(options: CodeBlockOptions) {
  const spec = createCodeBlockSpec(options);
  type Render = (typeof spec)['implementation']['render'];
  type NodeViewOutput = ReturnType<Render> & {
    /**
     * Không có trong type `BlockImplementation.render` của BlockNote nhưng CÓ
     * tới được ProseMirror: `createSpec.ts` ép nguyên object trả về thành
     * `NodeView` rồi đưa thẳng cho PM.
     */
    stopEvent?: (event: Event) => boolean;
  };

  const baseRender: Render = spec.implementation.render;

  const render: Render = function (block, editor) {
    const nodeView = baseRender.call(this, block, editor);

    const renderType = (this as { renderType?: string }).renderType;
    if (renderType !== 'nodeView') return nodeView;

    const select = nodeView.dom.querySelector('select');
    const host = select?.parentElement;
    // Cổng `if (options.supportedLanguages)` trong `createCodeBlockSpec` đóng,
    // hoặc thư viện đã đổi cấu trúc DOM. Trả về bản gốc thay vì dựng một thanh
    // công cụ mồ côi — và test `codeBlockSpec.test.ts` sẽ đỏ nếu là vế thứ hai.
    if (select === null || host === undefined || host === null) return nodeView;

    select.remove();

    const toolbar = createCodeBlockToolbar({
      languages: options.supportedLanguages ?? {},
      language: block.props.language,
      // Đọc từ contentDOM tại thời điểm BẤM: nội dung block đổi liên tục, còn
      // `block.content` là ảnh chụp lúc render. Bộ tô màu Shiki chỉ bọc thêm
      // <span>, `textContent` vẫn là mã gốc.
      getCode: () => nodeView.contentDOM?.textContent ?? '',
      onLanguageChange: (language) => {
        editor.updateBlock(block.id, { props: { language } });
      },
      editable: editor.isEditable,
    });
    host.appendChild(toolbar.element);

    const enhanced: NodeViewOutput = {
      ...nodeView,
      // Không có hai hàm này, ProseMirror coi thanh công cụ là một phần nội
      // dung nó quản lý: mọi lần đổi icon nút chép là một mutation lạ (PM dựng
      // lại nodeView), còn Enter/Space khi focus đang ở nút sẽ chui vào
      // `keyboardShortcuts` của code block và chèn xuống dòng vào MÃ.
      // `eventBelongsToView` của prosemirror-view leo cây DOM từ target và hỏi
      // đúng `stopEvent` này.
      ignoreMutation: (mutation) =>
        toolbar.owns(mutation.target) || nodeView.ignoreMutation?.(mutation) === true,
      stopEvent: (event) => toolbar.owns(event.target),
      destroy: () => {
        toolbar.destroy();
        nodeView.destroy?.();
      },
    };
    return enhanced;
  };

  return {
    ...spec,
    implementation: {
      ...spec.implementation,
      render,
    },
  };
}
