// Bộ giải URL file: /api/files/<id> trong Y.Doc luôn tương đối, giải ra URL tải được
// lúc dùng. Module không import gì vì block trong schema.ts (youtube, prompt) gọi nó,
// mà bundle agent chạy ở server cũng kéo schema.ts và không được chạm gocServer.ts
// (khongGoiServerTuongDoi.test.ts). App cài urlTep và urlServer một lần lúc khởi động
// (main.tsx); mặc định giữ nguyên URL, đúng cho bản web cùng origin, trang /p/ và server.

let hienTai: (url: string) => string = (url) => url
let giaiDuong: (duong: string) => string = (duong) => duong

export function setGiaiUrlTep(fn: (url: string) => string): void {
  hienTai = fn
}

export function giaiUrlTep(url: string): string {
  return hienTai(url)
}

export function setUrlServer(fn: (duong: string) => string): void {
  giaiDuong = fn
}

/** Cùng tên với `urlServer` của gocServer.ts có chủ ý: guard khongGoiServerTuongDoi chỉ nhận
 *  đường /api, /sync nằm trong một lời gọi tên `urlServer(…)`. */
export function urlServer(duong: string): string {
  return giaiDuong(duong)
}
