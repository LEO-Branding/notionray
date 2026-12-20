import type { PartialBlock } from '../blocknote/schema'
import { serializeHero } from '../blocknote/blocks/doc/docHeroModel'
import { o } from './oBang'
import { t } from '../i18n/dich'

/**
 * Template "Đặc tả tính năng" — mẫu bám bản HTML tham chiếu của người dùng.
 *
 * Đây là template ĐẦU TIÊN được thiết kế để xem ở kiểu tài liệu: mỗi tiêu đề cấp
 * 2 sinh ra một card, phần hero nằm ngoài mọi card. Vì thế cấu trúc H2 ở đây
 * không phải trang trí — nó LÀ bố cục. Cũng là chỗ duy nhất chứng minh bốn thành
 * phần của đợt này (callout / hero / nhãn tag / hai cột) làm việc cùng nhau.
 *
 * Nội dung là chỗ trống CÓ GỢI Ý, không phải đặc tả thật của một sản phẩm nào:
 * một mẫu mở ra đã "viết hộ" là mẫu nói dối. Cùng nguyên tắc với `buildKienTruc`
 * (không câu hỏi nào có sẵn đáp án).
 */
export function buildDacTaTinhNang(): PartialBlock[] {
  return [
    {
      type: 'docHero',
      props: {
        data: serializeHero({
          description: t('editor.mau.dacTa.nd.moTaHero'),
          badges: [t('editor.mau.baoGia.nd.banNhap'), 'Front-end', 'Back-end'],
        }),
      },
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.dacTa.nd.h1') },
    { type: 'bulletListItem', content: t('editor.mau.dacTa.nd.phamVi') },
    { type: 'bulletListItem', content: t('editor.mau.dacTa.nd.nguoiDung') },
    { type: 'bulletListItem', content: t('editor.mau.dacTa.nd.thuatNgu') },
    {
      type: 'callout',
      props: { tone: 'ok' },
      content:
        t('editor.mau.kienTruc.nd.ketQua'),
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.dacTa.nd.h2') },
    { type: 'docTag', props: { text: t('editor.mau.dacTa.nd.nhomChucNang') } },
    { type: 'heading', props: { level: 3 }, content: t('editor.mau.dacTa.nd.luongChinh') },
    { type: 'numberedListItem', content: t('editor.mau.dacTa.nd.b1') },
    { type: 'numberedListItem', content: t('editor.mau.dacTa.nd.b2') },
    { type: 'numberedListItem', content: t('editor.mau.dacTa.nd.b3') },
    {
      type: 'columnList',
      children: [
        {
          type: 'column',
          children: [
            { type: 'paragraph', content: t('editor.mau.dacTa.nd.fe.tieuDe') },
            { type: 'bulletListItem', content: t('editor.mau.dacTa.nd.fe.l1') },
            { type: 'bulletListItem', content: t('editor.mau.dacTa.nd.fe.l2') },
          ],
        },
        {
          type: 'column',
          children: [
            { type: 'paragraph', content: t('editor.mau.dacTa.nd.be.tieuDe') },
            { type: 'bulletListItem', content: t('editor.mau.dacTa.nd.be.l1') },
            { type: 'bulletListItem', content: t('editor.mau.dacTa.nd.be.l2') },
          ],
        },
      ],
    },
    {
      type: 'callout',
      props: { tone: 'warn' },
      content:
        t('editor.mau.dacTa.nd.luuY'),
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.dacTa.nd.h3') },
    {
      type: 'table',
      content: {
        type: 'tableContent',
        rows: [
          { cells: [o(t('editor.mau.dacTa.nd.bang.hangMuc')), o(t('editor.mau.dacTa.nd.bang.phuongAn'))] },
          { cells: [o(t('editor.mau.dacTa.nd.bang.luuO')), o('')] },
          { cells: [o(t('editor.mau.dacTa.nd.bang.aiXem')), o('')] },
          { cells: [o(t('editor.mau.dacTa.nd.bang.do')), o('')] },
        ],
      },
    },
  ]
}
