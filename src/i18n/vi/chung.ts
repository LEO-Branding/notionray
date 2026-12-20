import type en from '../en/chung'
import type { DichVung } from '../kieu'

export default {
  thuNoiSuy: 'Chào {ten}',
  soTrang: { other: '{n} trang' },
  homNay: 'Hôm nay {gio}',
  homQua: 'Hôm qua {gio}',
} satisfies DichVung<typeof en>
