/**
 * Dubbing is an opt-in module of the build (`VITE_NOTIONRAY_DUBBING=1`). Read on every
 * call, not once at import, so tests can stub the env per case. Existing `dubtrack`
 * blocks keep rendering when it is off: only entry points to dubbing check this.
 */
export function dubbingBat(): boolean {
  return import.meta.env.VITE_NOTIONRAY_DUBBING === '1'
}

/**
 * Đường dẫn `/dubbing` là cờ của chế độ lồng tiếng: app
 * không có router, Caddy trả `index.html` cho mọi path không phải `/p/`/`/api`.
 * Chỉ đúng hai dạng — không nhận tiền tố, để `/dubbing/<gì-đó>` không lặng lẽ
 * thành chế độ này. Khi module tắt thì `/dubbing` chỉ là một path lạ của app thường.
 */
export function laCheDoDub(pathname: string): boolean {
  return dubbingBat() && (pathname === '/dubbing' || pathname === '/dubbing/')
}
