// ---------------------------------------------------------------------------
// `toExternalHTML` cho bốn block của bộ template tài liệu (formQuestion,
// formSummary, quoteTable, progressTable).
//
// Không khai hook này, `createReactBlockSpec` rơi về DÙNG LẠI `render` cho
// đường export (`blockImplementation.toExternalHTML || blockImplementation.render`
// — @blocknote/react/src/schema/ReactBlockSpec.tsx, hàm `toExternalHTML` bọc
// trong `createReactBlockSpec`) — tức là component TƯƠNG TÁC (input, select,
// button) bị đem convert thẳng sang markdown. Hậu quả đã đo: nhãn nút ("Xoá
// câu", "+ Lựa chọn"), text của <option> ("Một lựa chọn", "Trọn gói") và —
// nặng nhất — câu rỗng-tự-sinh của `FormSummary` ("Chưa có câu hỏi nào trong
// trang. Thêm một khối câu hỏi để bắt đầu.") lọt thẳng vào file markdown xuất
// ra.
//
// Sau đợt "trường nhập đa dụng", HAI trong bốn block ở đây đã in ra chữ THẬT:
// - `formQuestion`: dữ liệu phẳng (`prompt` + `answer: string[]`), đọc thẳng
//   `block.props` qua `parseQuestion`/`answerText` là đủ.
// - `formSummary`: dữ liệu vẫn KHÔNG tự đủ tại chỗ — nó phải tổng hợp câu hỏi
//   nằm rải rác Ở NƠI KHÁC trong tài liệu, đúng thứ mà comment gốc phía trên
//   mô tả là "sai vì đọc `editor.document` luôn rỗng". Cách giải: nội dung
//   được TÍNH SẴN Ở NGOÀI (`formSummaryResolveBlocks.ts`, cùng khuôn với
//   `resolveFormulasInBlocks`) rồi nhét vào prop `frozen` NGAY TRƯỚC KHI
//   serialize — xem `FormSummaryExternalHTML` bên dưới đọc lại prop đó.
//
// `quoteTable`/`progressTable` VẪN giữ dòng giữ chỗ, và đó là chủ đích chứ
// không phải nợ còn lại: dữ liệu của chúng là JSON hình cây (milestone chứa
// hạng mục) và kết quả cần in ra là một CÁI BẢNG, không phải một câu — không
// có "tính sẵn rồi nhét vào prop chuỗi" nào cứu được hình dạng đó. Chỗ giữ chỗ
// ở đây chỉ báo TÊN khối, cùng cách PDF đã làm với `unsupportedBlockElement`
// trong pdfExport.tsx — dùng lại NGUYÊN VĂN bốn tên tiếng Việt ở đó để hai
// đường xuất (markdown, PDF) nói cùng một điều.
//
// Hai component còn placeholder KHÔNG khai tham số: type của `toExternalHTML`
// (`FC<ReactCustomBlockRenderProps<...> & {...}>`) chấp nhận một component
// nhận ít tham số hơn khai báo (hàm trong JS/TS luôn gọi được với ít đối số
// hơn cần) — cùng cách `blockMapping` của pdfExport.tsx bỏ qua tham số `block`
// khi không cần đọc nó. Hai component đã đọc dữ liệu thật (`formQuestion`,
// `formSummary`) khai `{ block }` vì chúng cần đọc `block.props`.
// ---------------------------------------------------------------------------

import { parseQuestion } from './blocks/form/formModel';
import { hienThiCauHoi } from './blocks/form/answerText';
import { choGiuChoXuat, TEN_KHOI_XUAT } from './chuXuat';

/** `<p>` để `htmlToMarkdown` (case `'p'` -> `serializeParagraph`,
 *  @blocknote/core/src/api/exporters/markdown/htmlToMarkdown.ts) sinh đúng
 *  một đoạn văn thuần — không mang theo bất kỳ điều khiển tương tác nào. */
function ChoChoKhoi({ ten }: { ten: string }) {
  return <p>{choGiuChoXuat(ten)}</p>;
}

/**
 * `toExternalHTML` của block `formQuestion`.
 *
 * KHÁC hai block `quoteTable`/`progressTable`: sau đợt "trường nhập đa dụng",
 * dữ liệu của block này là phẳng (`prompt` + `answer: string[]`), nên in ra
 * chữ được trọn vẹn ngay tại chỗ, không cần tính trước ở ngoài như
 * `formSummary`.
 *
 * Đọc `block.props` chứ không đọc `editor.document`: trên đường export,
 * document là của `exportEditor` dùng chung và LUÔN rỗng.
 */
export function FormQuestionExternalHTML({ block }: { block: { props: { data: string } } }) {
  const { cauHoi, dapAn } = hienThiCauHoi(parseQuestion(block.props.data));
  return (
    <div>
      <p>
        <strong>{cauHoi}</strong>
      </p>
      <p>{dapAn}</p>
    </div>
  );
}

/**
 * `toExternalHTML` của block `formSummary`.
 *
 * Nội dung đến từ prop `frozen` do `resolveSummariesInBlocks` gắn vào ngay
 * trước khi serialize. Không có `frozen` (block đi qua đường khác) thì giữ
 * dòng giữ chỗ cũ — thà báo "xem trên web" còn hơn xuất một khối tổng hợp
 * RỖNG trông như thể chưa ai trả lời câu nào.
 */
export function FormSummaryExternalHTML({ block }: { block: { props: Record<string, unknown> } }) {
  const frozen = block.props.frozen;
  if (typeof frozen !== 'string' || frozen === '') {
    return <ChoChoKhoi ten={TEN_KHOI_XUAT.tongHop} />;
  }
  // Một `<p>` cho mỗi CỤM dòng liền nhau, ngăn bởi dòng rỗng — không phải mỗi
  // DÒNG một `<p>`. `htmlToMarkdown` chèn một dòng trắng giữa hai `<p>`, mà
  // `frozen` là Markdown có cấu trúc: dòng trắng chen vào giữa các dòng `> `
  // liền nhau cắt một khối trích dẫn thành nhiều khối rời — đúng thứ mà
  // `formSummaryText.ts` đặt dấu `>` ở từng dòng để tránh. Dòng rỗng trong
  // `frozen` mới là ranh giới khối thật, nên cắt `<p>` đúng tại đó tái tạo lại
  // cấu trúc gốc. Nút "Sao chép MD" gọi thẳng `summaryToMarkdown` nên luôn ra
  // bản liền; đường xuất file phải khớp, kẻo cùng một hàm cho hai kết quả.
  //
  // Các dòng TRONG một cụm nối bằng ký tự `\n` TRẦN trong cùng một text node,
  // KHÔNG bằng `<br>`: `htmlToMarkdown` dịch `<br>` thành hard line break kiểu
  // CommonMark, tức một dấu `\` ở cuối dòng (`case 'br': result += '\\\n'`
  // trong `serializeInlineContent`, @blocknote/core 0.52.1). Dấu đó chỉ render
  // thành ngắt dòng khi đoạn văn còn tiếp tục ở dòng sau — mà ở đây dòng sau
  // luôn là một mục danh sách mới hoặc một dòng `> `, cả hai đều NGẮT đoạn văn
  // — nên nó lọt vào file `.md` gửi cho người khác dưới dạng một dấu gạch chéo
  // ngược lạc lõng ở mọi dòng trừ dòng cuối. Text node thì được chép NGUYÊN
  // VĂN (`result += child.textContent`), nên `\n` trần giữ đúng ranh giới dòng
  // mà không thêm ký hiệu nào — đây là điều kiện để file xuất ra TRÙNG KHỚP
  // bản clipboard, đúng tiêu chí ghi ở đoạn trên.
  const cum: string[][] = [];
  for (const dong of frozen.split('\n')) {
    if (dong.trim() === '') {
      if (cum.length > 0 && cum[cum.length - 1].length > 0) cum.push([]);
      continue;
    }
    if (cum.length === 0) cum.push([]);
    cum[cum.length - 1].push(dong);
  }

  return (
    <div>
      {cum
        .filter((dong) => dong.length > 0)
        .map((dong, i) => (
          <p key={i}>{dong.join('\n')}</p>
        ))}
    </div>
  );
}

/** `toExternalHTML` của block `quoteTable`. */
export function QuoteTableExternalHTML() {
  return <ChoChoKhoi ten={TEN_KHOI_XUAT.baoGia} />;
}

/** `toExternalHTML` của block `progressTable`. */
export function ProgressTableExternalHTML() {
  return <ChoChoKhoi ten={TEN_KHOI_XUAT.tienDo} />;
}
