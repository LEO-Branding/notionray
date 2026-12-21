// Bộ giải URL file: /api/files/<id> trong Y.Doc luôn tương đối, giải ra URL tải được
// lúc dùng. Module không import gì vì block trong schema.ts (youtube, prompt) gọi nó,
// mà bundle agent chạy ở server cũng kéo schema.ts và không được chạm gocServer.ts
// (khongGoiServerTuongDoi.test.ts). App cài urlTep một lần lúc khởi động (main.tsx);
// mặc định giữ nguyên URL, đúng cho bản web cùng origin và cho server.

let hienTai: (url: string) => string = (url) => url

export function setGiaiUrlTep(fn: (url: string) => string): void {
  hienTai = fn
}

export function giaiUrlTep(url: string): string {
  return hienTai(url)
}
