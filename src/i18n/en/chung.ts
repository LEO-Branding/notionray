export default {
  // thuNoiSuy và soTrang là fixture của dich.test.ts: giữ để test chạy trên catalog thật.
  thuNoiSuy: 'Hello {ten}',
  soTrang: { one: '{n} page', other: '{n} pages' },
  homNay: 'Today {gio}',
  homQua: 'Yesterday {gio}',
} as const
