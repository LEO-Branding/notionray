import { describe, expect, it } from 'vitest'
import { boQuaPhimAi, coTheMoAi, hienNutAiSua, laPhimAi, nenMoAiKhiGoSpace } from './aiTrigger'

describe('laPhimAi — Ctrl/Cmd+J (Ctrl+K đã thuộc về tìm kiếm)', () => {
  it.each([
    [{ key: 'j', ctrlKey: true, metaKey: false, altKey: false }, true],
    [{ key: 'J', ctrlKey: false, metaKey: true, altKey: false }, true],
    [{ key: 'j', ctrlKey: true, metaKey: false, altKey: true }, false],
    [{ key: 'k', ctrlKey: true, metaKey: false, altKey: false }, false],
    [{ key: 'j', ctrlKey: false, metaKey: false, altKey: false }, false],
  ])('%o → %s', (e, mong) => expect(laPhimAi(e)).toBe(mong))
})

describe('nenMoAiKhiGoSpace — chỉ paragraph RỖNG THẬT', () => {
  it('paragraph content rỗng → true', () =>
    expect(nenMoAiKhiGoSpace({ type: 'paragraph', content: [] })).toBe(true))
  it('paragraph có chữ → false', () =>
    expect(nenMoAiKhiGoSpace({ type: 'paragraph', content: [{ type: 'text', text: 'a' }] })).toBe(false))
  it('heading rỗng → false (chỉ paragraph)', () =>
    expect(nenMoAiKhiGoSpace({ type: 'heading', content: [] })).toBe(false))
  it('undefined → false', () => expect(nenMoAiKhiGoSpace(undefined)).toBe(false))
})

// Guard dùng chung cho cả 3 chỗ preventDefault trong Editor.tsx (Ctrl+J, space,
// và bên trong moCardAi) — tách ra để KHÔNG có chỗ nào lỡ preventDefault() rồi
// mới phát hiện guard fail (bug đã xảy ra: nuốt phím cách của người chưa cấu
// hình AI).
describe('coTheMoAi — điều kiện đủ để moCardAi thật sự mở card', () => {
  it('đang có card mở (aiDangMo !== null) → false dù các điều kiện khác đúng', () => {
    expect(coTheMoAi({}, () => Promise.resolve(''), () => true)).toBe(false)
  })
  it('goiAi chưa được tiêm (trang công khai) → false', () => {
    expect(coTheMoAi(null, undefined, () => true)).toBe(false)
  })
  it('daCoApiKey vắng mặt → false (coi như chưa có key, an toàn hơn)', () => {
    expect(coTheMoAi(null, () => Promise.resolve(''), undefined)).toBe(false)
  })
  it('daCoApiKey() trả false (chưa kết nối đồng bộ) → false', () => {
    expect(coTheMoAi(null, () => Promise.resolve(''), () => false)).toBe(false)
  })
  it('đủ cả 3 điều kiện → true', () => {
    expect(coTheMoAi(null, () => Promise.resolve(''), () => true)).toBe(true)
  })
})

// Guard ẩn nút "AI" trên formatting toolbar — Editor.tsx dùng CHUNG cho app
// chính lẫn trang công khai (`PublicPage.tsx` truyền `editable={false}`,
// không truyền `goiAi`), mà bản thân FormattingToolbar của BlockNote không tự
// lọc theo `editable`. Không guard thì khách xem trang công khai bôi đen chữ
// vẫn thấy nút AI hiện ra dù bấm vào không làm gì — một nút CHẾT trên UI công
// khai.
describe('hienNutAiSua — ẩn nút AI khi read-only hoặc chưa tiêm goiAi', () => {
  it('editable=false (trang công khai) → false dù có goiAi', () => {
    expect(hienNutAiSua(false, () => Promise.resolve(''))).toBe(false)
  })
  it('goiAi=undefined (trang công khai không tiêm) → false dù editable', () => {
    expect(hienNutAiSua(true, undefined)).toBe(false)
  })
  it('editable=true và có goiAi (app chính đã kết nối) → true', () => {
    expect(hienNutAiSua(true, () => Promise.resolve(''))).toBe(true)
  })
})

// Ctrl+J gắn trên `window` nên nó bắt phím ở MỌI nơi trong trang — kể cả khi
// người dùng đang gõ tiêu đề trang hay đang tìm kiếm. Trigger "gõ space" đã
// có guard `domEditor.contains(target)` từ đầu; Ctrl+J thì chưa, nên bấm nhầm
// giữa lúc đặt tên trang là card AI bật lên chắn ngang.
describe('boQuaPhimAi — Ctrl+J không cướp phím của ô nhập khác', () => {
  const domEditor = document.createElement('div')
  const trongEditor = document.createElement('p')
  domEditor.appendChild(trongEditor)

  it('phím phát ra TỪ TRONG editor → xử lý', () => {
    expect(boQuaPhimAi(trongEditor, domEditor)).toBe(false)
  })

  it('đang gõ trong <input> (ô tiêu đề trang) → bỏ qua, trả phím cho trình duyệt', () => {
    expect(boQuaPhimAi(document.createElement('input'), domEditor)).toBe(true)
  })

  it('đang gõ trong <textarea> → bỏ qua', () => {
    expect(boQuaPhimAi(document.createElement('textarea'), domEditor)).toBe(true)
  })

  // Ô tìm kiếm và các popover dùng contenteditable cũng phải được tôn trọng,
  // không chỉ input/textarea.
  it('đang gõ trong contenteditable NGOÀI editor → bỏ qua', () => {
    const ngoai = document.createElement('div')
    ngoai.setAttribute('contenteditable', 'true')
    expect(boQuaPhimAi(ngoai, domEditor)).toBe(true)
  })

  // Giữ nguyên nét "toàn cục" vốn có: bấm Ctrl+J sau khi click vào chỗ trống
  // vẫn mở card. Chỉ chặn đúng trường hợp đang gõ vào một ô nhập KHÁC.
  it('focus ở vùng thường (không phải ô nhập) → vẫn xử lý', () => {
    expect(boQuaPhimAi(document.createElement('div'), domEditor)).toBe(false)
    expect(boQuaPhimAi(document.body, domEditor)).toBe(false)
  })

  it('không xác định được DOM editor → vẫn xử lý, không tự khoá tính năng', () => {
    expect(boQuaPhimAi(document.createElement('div'), undefined)).toBe(false)
  })

  // `target` của KeyboardEvent có thể là window/document (không phải Node).
  it('target không phải Node → không bỏ qua', () => {
    expect(boQuaPhimAi(null, domEditor)).toBe(false)
  })
})
