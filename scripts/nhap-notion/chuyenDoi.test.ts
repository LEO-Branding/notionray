import { describe, it, expect } from 'vitest'
import { chuyenDoiMarkdown, catTieuDe, phanTichCsv, chuyenDoiCsv, chuyenDoiHtml } from './chuyenDoi'

describe('chuyenDoiMarkdown', () => {
  it('lấy tiêu đề từ dòng h1 đầu tiên và gỡ dòng đó khỏi thân', () => {
    const kq = chuyenDoiMarkdown('# Cấu hình Supabase\n\nĐoạn một.\n', 'ten-du-phong')
    expect(kq.tieuDe).toBe('Cấu hình Supabase')
    expect(kq.markdown).toBe('Đoạn một.')
  })

  it('dùng tên dự phòng khi file không mở đầu bằng h1', () => {
    const kq = chuyenDoiMarkdown('Chỉ có đoạn văn.\n', 'Ghi chú nhanh')
    expect(kq.tieuDe).toBe('Ghi chú nhanh')
    expect(kq.markdown).toBe('Chỉ có đoạn văn.')
  })

  it('dùng tên dự phòng khi h1 CÓ mặt nhưng chỉ toàn khoảng trắng (I4 — title rỗng bị API từ chối 400, đo trên 813 trang thật: 13 trang dính)', () => {
    const kq = chuyenDoiMarkdown('#  \n\nĐoạn một.\n', 'Ghi chú nhanh')
    expect(kq.tieuDe).toBe('Ghi chú nhanh')
  })

  it('thu ảnh cục bộ vào media và bỏ qua ảnh URL ngoài', () => {
    const kq = chuyenDoiMarkdown(
      '# T\n\n![a](image%2026.png)\n\n![b](https://supabase.com/x.svg)\n',
      'T',
    )
    expect(kq.media).toEqual([{ token: 'image%2026.png', dich: 'image 26.png' }])
  })

  it('không cắt cụt đường dẫn ảnh chứa dấu ngoặc đơn cân bằng (đo trên 708 file thật: Notion mã hoá khoảng trắng thành %20 nhưng KHÔNG mã hoá ( ) trong tên thư mục/tệp — 9 ảnh bị cắt cụt tại dấu ) đầu tiên trước bản vá này)', () => {
    const kq = chuyenDoiMarkdown(
      '# T\n\n![](Upsell%20(between%20checkout%20&%20thank%20you)%2037d283f0/Untitled.png)\n',
      'T',
    )
    expect(kq.media).toEqual([
      { token: 'Upsell%20(between%20checkout%20&%20thank%20you)%2037d283f0/Untitled.png', dich: 'Upsell (between checkout & thank you) 37d283f0/Untitled.png' },
    ])
  })

  it('không mất trắng ảnh khi tên thư mục có dấu ( KHÔNG cân bằng (Notion cắt ngắn tên thư mục dài, giữ hash ở cuối, có thể cắt đứt dấu ) đóng — đo trên 708 file thật: một cách vá "chỉ chấp nhận ngoặc cân bằng" làm CẢ 13 ảnh của 1 file biến mất, vì toàn chuỗi chỉ có ĐÚNG một dấu ) — chính là dấu đóng markdown, không phải cặp)', () => {
    const kq = chuyenDoiMarkdown(
      '# T\n\n![](Huong%20dan%20ChatGPT%20(co%20c4c39352/Untitled.png)\n',
      'T',
    )
    expect(kq.media).toEqual([
      { token: 'Huong%20dan%20ChatGPT%20(co%20c4c39352/Untitled.png', dich: 'Huong dan ChatGPT (co c4c39352/Untitled.png' },
    ])
  })

  it('thu link chéo sang file trang khác, giải mã phần trăm', () => {
    const kq = chuyenDoiMarkdown(
      '# T\n\n[Part 1](Part%201%20Hooks%20aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.md)\n',
      'T',
    )
    expect(kq.lienKet).toEqual([
      { token: 'Part%201%20Hooks%20aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.md', dich: 'Part 1 Hooks aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.md' },
    ])
  })

  it('không nhầm link http thành link chéo', () => {
    const kq = chuyenDoiMarkdown('# T\n\n[web](https://example.com/a.md)\n', 'T')
    expect(kq.lienKet).toEqual([])
  })

  it('chuẩn hoá CRLF về LF', () => {
    expect(chuyenDoiMarkdown('# T\r\n\r\nMột\r\nHai\r\n', 'T').markdown).toBe('Một\nHai')
  })

  it('gỡ BOM ở đầu file trước khi phân tích — file export thật mở đầu bằng U+FEFF', () => {
    const coBom = chuyenDoiMarkdown('﻿# T\n\nĐoạn một.\n', 'T')
    const khongBom = chuyenDoiMarkdown('# T\n\nĐoạn một.\n', 'T')
    expect(coBom).toEqual(khongBom)
  })

  it('thu link chéo có anchor, dich bỏ phần anchor để tra file theo tên', () => {
    const kq = chuyenDoiMarkdown('# T\n\n[Xem thêm](Trang%20khac.md#mot-de-muc)\n', 'T')
    expect(kq.lienKet).toEqual([
      { token: 'Trang%20khac.md#mot-de-muc', dich: 'Trang khac.md' },
    ])
  })

  it('gỡ backslash escape trong dich của link chéo, GIỮ token y nguyên (F1 — exportBlocksToMarkdown thoát ký tự markdown trong URL như `\\(`/`\\)`; thuThamChieu gỡ anchor rồi giải mã nhưng không gỡ backslash, nên dich mang \\( trong khi vaLienKetMarkdown so path.resolve với tên file THẬT trên đĩa vốn không có backslash — đo trên 707 trang HTML: 38 link chéo trượt trên 8 trang, 38/38 tra ra ngay khi gỡ escape)', () => {
    const kq = chuyenDoiMarkdown(
      '# T\n\n[Bảng giá](Health%20\\(s%E1%BB%A9c%20kho%E1%BA%BB\\)%203a15.html)\n',
      'T',
    )
    expect(kq.lienKet).toEqual([
      { token: 'Health%20\\(s%E1%BB%A9c%20kho%E1%BA%BB\\)%203a15.html', dich: 'Health (sức khoẻ) 3a15.html' },
    ])
  })
})

describe('catTieuDe', () => {
  it('cắt còn 200 ký tự vì API trả 400 khi dài hơn', () => {
    expect(catTieuDe('x'.repeat(250))).toHaveLength(200)
  })

  it('giữ nguyên tiêu đề ngắn và bỏ khoảng trắng thừa', () => {
    expect(catTieuDe('  Ghi chú  ')).toBe('Ghi chú')
  })
})

describe('phanTichCsv', () => {
  it('đọc ô có dấu phẩy nằm trong ngoặc kép', () => {
    expect(phanTichCsv('a,b\n"x,y",z\n')).toEqual([['a', 'b'], ['x,y', 'z']])
  })

  it('đọc ô có dấu ngoặc kép thoát đôi và xuống dòng bên trong', () => {
    expect(phanTichCsv('a\n"nói ""thế"" rồi\nxuống dòng"\n')).toEqual([['a'], ['nói "thế" rồi\nxuống dòng']])
  })

  it('bỏ dòng rỗng cuối file', () => {
    expect(phanTichCsv('a,b\n1,2\n\n')).toEqual([['a', 'b'], ['1', '2']])
  })

  it('gỡ BOM ở đầu file trước khi phân tích — file export thật mở đầu bằng U+FEFF', () => {
    expect(phanTichCsv('﻿Name,About\nA,1\n')).toEqual(phanTichCsv('Name,About\nA,1\n'))
  })

  it('giữ hàng rỗng nằm giữa file, chỉ bỏ dòng trắng ở CUỐI mảng', () => {
    expect(phanTichCsv('a,b\n1,2\n\n3,4\n\n')).toEqual([['a', 'b'], ['1', '2'], [''], ['3', '4']])
  })
})

describe('chuyenDoiCsv', () => {
  it('dựng bảng markdown với hàng đầu làm header', () => {
    const kq = chuyenDoiCsv('Ten,So\nA,1\nB,2\n', 'Bảng')
    expect(kq.tieuDe).toBe('Bảng')
    expect(kq.markdown).toBe('| Ten | So |\n| --- | --- |\n| A | 1 |\n| B | 2 |')
  })

  it('thoát dấu gạch đứng và xuống dòng trong ô để không phá bảng', () => {
    const kq = chuyenDoiCsv('Ten\n"a|b\nc"\n', 'Bảng')
    expect(kq.markdown).toBe('| Ten |\n| --- |\n| a\\|b c |')
  })

  it('CSV rỗng vẫn ra markdown khác rỗng — API trả 400 nếu gửi chuỗi trắng', () => {
    expect(chuyenDoiCsv('', 'Bảng').markdown.trim().length).toBeGreaterThan(0)
  })
})

describe('chuyenDoiHtml', () => {
  const gia = (html: string) => `[markdown của: ${html.length} ký tự]`

  it('lấy tiêu đề từ h1.page-title và không đưa nó vào thân', () => {
    const html = '<html><body><article><header><h1 class="page-title">Note: Proxmox VE 8</h1></header><div class="page-body"><p>Xin chào</p></div></body></html>'
    const kq = chuyenDoiHtml(html, 'ten-du-phong', () => 'Xin chào')
    expect(kq.tieuDe).toBe('Note: Proxmox VE 8')
    expect(kq.markdown).toBe('Xin chào')
  })

  it('giải mã thực thể HTML trong tiêu đề', () => {
    const html = '<h1 class="page-title">A &amp; B</h1><div class="page-body"><p>x</p></div>'
    expect(chuyenDoiHtml(html, 'du-phong', gia).tieuDe).toBe('A & B')
  })

  it('dùng tên dự phòng khi trang không có h1.page-title', () => {
    expect(chuyenDoiHtml('<div class="page-body"><p>x</p></div>', 'Tên file', gia).tieuDe).toBe('Tên file')
  })

  it('dùng tên dự phòng khi h1.page-title CÓ mặt nhưng RỖNG (I4 — Notion vẫn ghi <h1 class="page-title"></h1> rỗng cho trang không đặt tên, không phải thiếu thẻ; title rỗng bị API từ chối 400, đo trên 813 trang thật: 13 trang dính)', () => {
    const html = '<h1 class="page-title"></h1><div class="page-body"><p>x</p></div>'
    expect(chuyenDoiHtml(html, 'Tên file', gia).tieuDe).toBe('Tên file')
  })

  it('chỉ đưa phần page-body cho bộ chuyển đổi, không đưa cả header', () => {
    const html = '<h1 class="page-title">Tiêu đề</h1><div class="page-body"><p>THÂN</p></div>'
    let nhanDuoc = ''
    chuyenDoiHtml(html, 'x', (h) => { nhanDuoc = h; return 'ok' })
    expect(nhanDuoc).toContain('THÂN')
    expect(nhanDuoc).not.toContain('page-title')
  })

  it('thu ảnh cục bộ từ markdown mà bộ chuyển đổi trả về', () => {
    const kq = chuyenDoiHtml(
      '<div class="page-body"><p>x</p></div>',
      'x',
      () => '![](Note%20Proxmox/Untitled.png)',
    )
    expect(kq.media).toEqual([{ token: 'Note%20Proxmox/Untitled.png', dich: 'Note Proxmox/Untitled.png' }])
  })

  it('thu link chéo có anchor (chuyenDoiMarkdown và chuyenDoiHtml phải xử lý anchor giống nhau)', () => {
    const kq = chuyenDoiHtml(
      '<div class="page-body"><p>x</p></div>',
      'x',
      () => '[Xem thêm](Trang%20khac.md#mot-de-muc)',
    )
    expect(kq.lienKet).toEqual([
      { token: 'Trang%20khac.md#mot-de-muc', dich: 'Trang khac.md' },
    ])
  })

  it('kéo <figcaption> ra khỏi <figure> thành <p> NGAY SAU, TRƯỚC khi đưa cho bộ chuyển đổi (I3 — đo trên 708 file thật: bộ chuyển đổi không có mapping cho figcaption, cả khối figure bị nhả HTML thô nếu không tiền xử lý; <figure><a><img></a></figure> MỘT MÌNH đã hoạt động đúng nên không cần đụng gì khác bên trong)', () => {
    const html = '<div class="page-body"><figure id="x" class="image"><a href="a%20b.png"><img src="a%20b.png"/></a><figcaption>Chú <a href="https://x.com">thích</a></figcaption></figure></div>'
    let nhanDuoc = ''
    chuyenDoiHtml(html, 'x', (h) => { nhanDuoc = h; return 'ok' })
    expect(nhanDuoc).not.toContain('<figcaption')
    expect(nhanDuoc).toContain('<figure')
    expect(nhanDuoc).toContain('<img src="a%20b.png"')
    expect(nhanDuoc).toContain('<p>Chú <a href="https://x.com">thích</a></p>')
  })

  it('ảnh có chú thích vẫn thu được vào media sau khi tiền xử lý figcaption', () => {
    const kq = chuyenDoiHtml(
      '<div class="page-body"><figure><a href="a%20b.png"><img src="a%20b.png"/></a><figcaption>Chú thích</figcaption></figure></div>',
      'x',
      () => '![](a%20b.png)\n\nChú thích',
    )
    expect(kq.media).toEqual([{ token: 'a%20b.png', dich: 'a b.png' }])
  })

  it('giải mã thực thể số dạng hex trong tiêu đề (I2 — Notion phát &#x27; cho dấu nháy đơn, không phải &#39; thập phân)', () => {
    const html = '<h1 class="page-title">What&#x27;s included</h1><div class="page-body"><p>x</p></div>'
    expect(chuyenDoiHtml(html, 'du-phong', gia).tieuDe).toBe("What's included")
  })
})
