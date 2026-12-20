import type { PartialBlock } from '../blocknote/schema'
import { serializeHero } from '../blocknote/blocks/doc/docHeroModel'
import { serializeQuestion, EMPTY_QUESTION } from '../blocknote/blocks/form/formModel'
import { t } from '../i18n/dich'

/**
 * Template "Tìm hiểu & chốt kiến trúc".
 *
 * CỐ Ý chỉ ra năm trường mẫu — mỗi kiểu hay dùng một cái — chứ không phải một
 * bộ câu hỏi dựng sẵn: người dùng tự thêm bằng nút "+ Câu hỏi" trong block. Năm
 * trường này là để thấy ngay các kiểu trông thế nào và sửa/xoá dễ.
 *
 * Không trường nào có sẵn đáp án: một mẫu mở ra đã "trả lời" hộ là mẫu nói dối.
 *
 * Mở đầu bằng hero chứ không phải h1: kiểu tài liệu đã có tiêu đề trang riêng,
 * thêm một h1 nữa trong thân bài là hai tiêu đề chồng nhau.
 */
export function buildKienTruc(): PartialBlock[] {
  return [
    {
      type: 'docHero',
      props: {
        data: serializeHero({
          description: t('editor.mau.kienTruc.nd.moTaHero'),
          badges: [t('editor.mau.kienTruc.nd.khaoSat'), t('editor.mau.kienTruc.nd.noiBo')],
        }),
      },
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.kienTruc.nd.h1') },
    { type: 'bulletListItem', content: t('editor.mau.kienTruc.nd.bc1') },
    { type: 'bulletListItem', content: t('editor.mau.kienTruc.nd.bc2') },
    { type: 'bulletListItem', content: t('editor.mau.kienTruc.nd.bc3') },
    {
      type: 'callout',
      props: { tone: 'ok' },
      content:
        t('editor.mau.kienTruc.nd.ketQua'),
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.kienTruc.nd.h2') },
    { type: 'docTag', props: { text: t('editor.mau.kienTruc.nd.canChot') } },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.kienTruc.nd.loaiUngDung.key'),
          prompt: t('editor.mau.kienTruc.nd.loaiUngDung.prompt'),
          kind: 'single',
          options: [
            { id: 'o1', label: 'Web app (SPA)' },
            { id: 'o2', label: t('editor.mau.kienTruc.nd.loaiUngDung.ssr') },
            { id: 'o3', label: t('editor.mau.kienTruc.nd.loaiUngDung.diDong') },
            { id: 'o4', label: t('editor.mau.kienTruc.nd.loaiUngDung.chiApi') },
          ],
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.kienTruc.nd.xacThuc.key'),
          prompt: t('editor.mau.kienTruc.nd.xacThuc.prompt'),
          kind: 'multi',
          options: [
            { id: 'o1', label: t('editor.mau.kienTruc.nd.xacThuc.emailMk') },
            { id: 'o2', label: 'OIDC / SSO' },
            { id: 'o3', label: t('editor.mau.kienTruc.nd.xacThuc.magic') },
            { id: 'o4', label: t('editor.mau.kienTruc.nd.xacThuc.oauth') },
          ],
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.kienTruc.nd.uuTien.key'),
          prompt: t('editor.mau.kienTruc.nd.uuTien.prompt'),
          kind: 'select',
          options: [
            { id: 'o1', label: t('editor.mau.kienTruc.nd.uuTien.chan') },
            { id: 'o2', label: t('editor.mau.kienTruc.nd.uuTien.cao') },
            { id: 'o3', label: t('editor.mau.kienTruc.nd.uuTien.binhThuong') },
            { id: 'o4', label: t('editor.mau.kienTruc.nd.uuTien.khiRanh') },
          ],
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.kienTruc.nd.hanChot.key'),
          prompt: t('editor.mau.kienTruc.nd.hanChot.prompt'),
          kind: 'date',
        }),
      },
    },
    {
      type: 'formQuestion',
      props: {
        data: serializeQuestion({
          ...EMPTY_QUESTION,
          key: t('editor.mau.kienTruc.nd.rangBuoc.key'),
          prompt: t('editor.mau.kienTruc.nd.rangBuoc.prompt'),
          kind: 'text',
        }),
      },
    },

    { type: 'heading', props: { level: 2 }, content: t('editor.mau.kienTruc.nd.h3') },
    {
      type: 'formSummary',
      props: { data: JSON.stringify({ title: t('editor.mau.kienTruc.nd.tieuDeTongHop') }) },
    },
  ]
}
