interface ImportMetaEnv {
  // Id plugin phân tách bằng dấu phẩy; vắng mặt = không bật plugin nào.
  readonly VITE_NOTIONRAY_PLUGINS: string | undefined
  // '1' turns the dubbing module on; anything else (or unset) leaves it off.
  readonly VITE_NOTIONRAY_DUBBING: string | undefined
  // Gốc server khi app không chạy trên origin của server; rỗng = cùng origin.
  readonly VITE_SERVER_URL: string | undefined
}
