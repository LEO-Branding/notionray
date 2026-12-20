import type { PartialBlock } from '../blocknote/schema'
import { serializeHero } from '../blocknote/blocks/doc/docHeroModel'
import { serializeQuestion, EMPTY_QUESTION } from '../blocknote/blocks/form/formModel'
import { hang } from './oBang'
import { t } from '../i18n/dich'

/**
 * Template "Báo giá chi tiết".
 *
 * Bảng là bảng CHUẨN có công thức, không phải block báo giá chuyên biệt: cột
 * thêm bớt tự do, và cách tính hiện ra để người đọc kiểm được thay vì nằm trong
 * code. Thứ tự tính giữ đúng nếp cũ — chiết khấu trước, thuế tính trên phần sau
 * chiết khấu.
 *
 * Số trong công thức dùng DẤU CHẤM (`0.1`) và tham số ngăn bằng DẤU CHẤM PHẨY:
 * đó là luật của tokenizer, ngược với luật gõ số vào ô (dấu phẩy kiểu Việt vẫn
 * đọc đúng). `mauCongThuc.test.ts` khoá cả hai điều này.
 *
 * Trường "Phương án khách chốt" ở cuối: đợt này chủ trang tự chọn sau khi khách
 * trả lời qua kênh khác. Khi mở đường ghi cho trang công khai,
 * khách tự chọn vào ĐÚNG block này — không phải đổi cấu trúc gì.
 *
 * Chữ theo ngôn ngữ UI lúc tạo trang; công thức, ô số và id lựa chọn giống nhau ở mọi
 * ngôn ngữ. Mọi `t()` nằm trong hàm: hằng module sẽ đóng băng ngôn ngữ lúc nạp.
 */
export function buildBaoGia(): PartialBlock[] {
  return [
    {
      type: 'docHero',
      props: {
        data: serializeHero({
          description: t('editor.mau.baoGia.nd.moTaHero'),
          badges: [t('editor.mau.baoGia.nd.banNhap'), t('editor.mau.baoGia.nd.hieuLuc30')],
        }),
      },
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.baoGia.nd.h1') },
    { type: 'bulletListItem', content: t('editor.mau.baoGia.nd.pv1') },
    { type: 'bulletListItem', content: t('editor.mau.baoGia.nd.pv2') },
    { type: 'bulletListItem', content: t('editor.mau.baoGia.nd.pv3') },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.baoGia.nd.h2') },
    {
      type: 'table',
      content: {
        type: 'tableContent',
        rows: [
          hang(t('editor.mau.baoGia.nd.cot.hangMuc'), t('editor.mau.baoGia.nd.cot.soGio'), t('editor.mau.baoGia.nd.cot.donGia'), t('editor.mau.baoGia.nd.cot.thanhTien')),
          hang(t('editor.mau.baoGia.nd.hang.csdl'), '8', '500000', '=B2*C2'),
          hang(t('editor.mau.baoGia.nd.hang.xacThuc'), '16', '500000', '=B3*C3'),
          hang(t('editor.mau.baoGia.nd.hang.baoCao'), '', '20000000', '=C4'),
          hang(t('editor.mau.baoGia.nd.hang.tamTinh'), '', '', '=SUM(D2:D4)'),
          hang(t('editor.mau.baoGia.nd.hang.chietKhau'), '', '', '=ROUND(D5*0.1)'),
          hang(t('editor.mau.baoGia.nd.hang.sauChietKhau'), '', '', '=D5-D6'),
          hang(t('editor.mau.baoGia.nd.hang.thue'), '', '', '=ROUND(D7*0.08)'),
          hang(t('editor.mau.baoGia.nd.hang.tongCong'), '', '', '=VND(D7+D8)'),
        ],
      },
    },
    {
      type: 'callout',
      props: { tone: 'warn' },
      content:
        t('editor.mau.baoGia.nd.luuY', {
          thanhTien: t('editor.mau.baoGia.nd.cot.thanhTien'),
          tamTinh: t('editor.mau.baoGia.nd.hang.tamTinh'),
        }),
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.baoGia.nd.h3') },
    {
      type: 'paragraph',
      content:
        t('editor.mau.baoGia.nd.thanhToan'),
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.baoGia.nd.hieuLucDen.key'),
          prompt: t('editor.mau.baoGia.nd.hieuLucDen.prompt'),
          kind: 'date',
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.baoGia.nd.chot.key'),
          prompt: t('editor.mau.baoGia.nd.chot.prompt'),
          kind: 'select',
          options: [
            { id: 'o1', label: t('editor.mau.baoGia.nd.chot.a') },
            { id: 'o2', label: t('editor.mau.baoGia.nd.chot.b') },
            { id: 'o3', label: t('editor.mau.baoGia.nd.chot.c') },
          ],
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.baoGia.nd.duyet.key'),
          prompt: t('editor.mau.baoGia.nd.duyet.key'),
          kind: 'check',
        }),
      },
    },
  ]
}
