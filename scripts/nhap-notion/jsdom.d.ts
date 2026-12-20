// `jsdom` không kèm file khai kiểu, và gói `@types/jsdom` chỉ có trong
// `server/node_modules` (server/package.json), không có ở node_modules gốc —
// trong worktree `node_modules` gốc có thể là junction sang checkout chính, không được
// `npm install` thêm gói ở đây (xem AGENTS.md). Khai tối giản đúng phần dùng
// trong `domGia.ts`: dựng DOM giả rồi đọc `window` để copy global.
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string)
    window: unknown
  }
}
