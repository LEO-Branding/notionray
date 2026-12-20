import type { PartialBlock } from '../blocknote/schema'
import { serializeHero } from '../blocknote/blocks/doc/docHeroModel'
import { serializeQuestion, EMPTY_QUESTION } from '../blocknote/blocks/form/formModel'
import { hang } from './oBang'
import { t } from '../i18n/dich'

/**
 * Template "Theo dõi tiến độ".
 *
 * Hai bảng chuẩn thay cho block tiến độ chuyên biệt: bảng tổng quan tính phần
 * trăm bằng công thức, bảng việc liệt kê chi tiết. Đổi lại so với block cũ:
 * KHÔNG còn dropdown trạng thái, thanh phần trăm, hay tô đỏ việc quá hạn — đánh
 * đổi đã chốt với chủ dự án để lấy bảng thêm/bớt cột tự do. Callout trong mẫu
 * nói thẳng điều đó với người dùng.
 *
 * Việc mẫu KHÔNG đặt hạn: hạn cứng viết vào mẫu sẽ thành quá hạn ngay khi ngày
 * đó trôi qua, nên ai mở mẫu sau mốc đó cũng thấy một bảng sai chưa làm gì.
 *
 * `PCT` trả về CHUỖI đã định dạng chứ không phải số, nên đừng cộng cột Tiến độ —
 * hàng tổng ở đây tính từ cột số thô (B, C) chứ không từ cột D.
 *
 * Cột `%` của bảng việc viết `'0%'` chứ KHÔNG phải `'0'`, và hàng trung bình bọc
 * `PCT` lại: `parseCellNumber` đọc `'50%'` ra 0,5 nhưng đọc `'50'` ra 50 — lệch
 * đúng 100 lần, mà 50 vẫn là số hợp lệ nên không mã lỗi nào chặn. Ô mẫu là thứ
 * dạy người dùng gõ theo lối nào, nên cả hai bảng phải nói cùng một quy ước.
 */
export function buildTienDo(): PartialBlock[] {
  return [
    {
      type: 'docHero',
      props: {
        data: serializeHero({
          description: t('editor.mau.tienDo.nd.moTaHero'),
          badges: [t('editor.mau.tienDo.nd.capNhat')],
        }),
      },
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.tienDo.nd.h1') },
    {
      type: 'table',
      content: {
        type: 'tableContent',
        rows: [
          hang(t('editor.mau.tienDo.nd.tq.giaiDoan'), t('editor.mau.tienDo.nd.tq.soViec'), t('editor.mau.tienDo.nd.tq.daXong'), t('editor.mau.tienDo.nd.tq.tienDo')),
          hang(t('editor.mau.tienDo.nd.tq.gd1'), '2', '0', '=PCT(C2/B2)'),
          hang(t('editor.mau.tienDo.nd.tq.gd2'), '1', '0', '=PCT(C3/B3)'),
          hang(t('editor.mau.tienDo.nd.tq.toanDuAn'), '=SUM(B2:B3)', '=SUM(C2:C3)', '=PCT(C4/B4)'),
        ],
      },
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.tienDo.nd.h2') },
    { type: 'docTag', props: { text: t('editor.mau.tienDo.nd.dangTheoDoi') } },
    {
      type: 'table',
      content: {
        type: 'tableContent',
        rows: [
          hang(t('editor.mau.tienDo.nd.viec.viec'), t('editor.mau.tienDo.nd.viec.phuTrach'), t('editor.mau.tienDo.nd.viec.trangThai'), t('editor.mau.tienDo.nd.viec.han'), '%'),
          hang(t('editor.mau.tienDo.nd.viec.csdl'), '', t('editor.mau.tienDo.nd.viec.chuaLam'), '', '0%'),
          hang(t('editor.mau.tienDo.nd.viec.khung'), '', t('editor.mau.tienDo.nd.viec.chuaLam'), '', '0%'),
          hang(t('editor.mau.tienDo.nd.viec.baoCao'), '', t('editor.mau.tienDo.nd.viec.chuaLam'), '', '0%'),
          hang(t('editor.mau.tienDo.nd.viec.trungBinh'), '', '', '', '=PCT(AVERAGE(E2:E4))'),
        ],
      },
    },
    {
      type: 'callout',
      props: { tone: 'warn' },
      content:
        t('editor.mau.tienDo.nd.luuY', {
          han: t('editor.mau.tienDo.nd.viec.han'),
          trangThai: t('editor.mau.tienDo.nd.viec.trangThai'),
        }),
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.tienDo.nd.h3') },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.tienDo.nd.mucRuiRo.key'),
          prompt: t('editor.mau.tienDo.nd.mucRuiRo.prompt'),
          kind: 'scale',
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.tienDo.nd.kyCapNhat.key'),
          prompt: t('editor.mau.tienDo.nd.kyCapNhat.prompt'),
          kind: 'date',
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.tienDo.nd.vuongMac.key'),
          prompt: t('editor.mau.tienDo.nd.vuongMac.prompt'),
          kind: 'text',
        }),
      },
    },
  ]
}
