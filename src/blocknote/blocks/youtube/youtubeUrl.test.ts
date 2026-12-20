import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { docVideoId } from './youtubeUrl'

/**
 * Bảng ca DÙNG CHUNG với `server/src/duLieuTask.test.ts`.
 *
 * `docVideoId` tồn tại hai bản — một bên app, một bên server — vì hai bên nằm
 * ở hai tsconfig khác nhau và server không import xuyên sang `src/`. Hai bản
 * cài đặt thì phải có MỘT bảng ca, nếu không chúng trôi lệch trong im lặng:
 * client nhận một link mà server từ chối (hoặc ngược lại) chỉ lộ ra ở 400 lúc
 * người dùng bấm. Đọc bằng `fs` chứ không `import`: JSON không thuộc chương
 * trình TypeScript nào nên không mở thêm một cạnh phụ thuộc chéo.
 */
const CA = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../../../tools/fixtures/youtube-url-cases.json'),
    'utf8',
  ),
) as [string, string | null][]

describe('docVideoId', () => {
  it.each(CA)('%s → %s', (url, id) => expect(docVideoId(url)).toBe(id))
})
