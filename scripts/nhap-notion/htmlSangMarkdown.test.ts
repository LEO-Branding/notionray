import { describe, it, expect } from 'vitest'
import { htmlSangMarkdown } from './htmlSangMarkdown'
import { chuyenDoiHtml } from './chuyenDoi'

// Project `nhap` chạy jsdom nên `document` có sẵn; ở CLI thì `domGia.ts` lo.
describe('htmlSangMarkdown', () => {
  it('đổi tiêu đề và đoạn văn sang markdown', () => {
    expect(htmlSangMarkdown('<h2>Mục</h2><p>Đoạn văn.</p>')).toContain('## Mục')
  })

  it('giữ ảnh với đường dẫn tương đối y như trong bản export', () => {
    const md = htmlSangMarkdown('<figure><img src="Note%20Proxmox/Untitled.png"/></figure>')
    expect(md).toContain('Note%20Proxmox/Untitled.png')
  })

  it('đổi bảng HTML thành bảng markdown', () => {
    // Bảng chỉ dùng <td> (không <th>) — chính htmlToMarkdown.ts của BlockNote
    // (serializeTable, biến `hasHeader`) CỐ Ý chèn một hàng header RỖNG trong
    // trường hợp này (code có ghi rõ "No header — emit empty header +
    // separator"), nên hàng "A B" nằm ở DÒNG DỮ LIỆU thứ nhất, không phải
    // dòng header. Đây là hành vi thật của app, không phải lỗi ở đây.
    const md = htmlSangMarkdown('<table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>')
    expect(md).toContain('| ---')
    expect(md).toMatch(/\|\s*A\s*\|\s*B\s*\|/)
    // Khoá hành vi cho khỏi trôi: hàng ĐẦU TIÊN của bảng không header là một
    // hàng RỖNG (không phải tai nạn — đây là hợp đồng cố ý của chính
    // htmlToMarkdown.ts, xem comment ở trên).
    expect(md.split('\n')[0]).toMatch(/^\|(\s+\|)+$/)
  })

  it('không để lọt thẻ script vào markdown', () => {
    expect(htmlSangMarkdown('<p>an toàn</p><script>alert(1)</script>')).not.toContain('alert(1)')
  })

  it('ảnh có chú thích (figure/figcaption thật của Notion) ra đúng markdown qua chuyenDoiHtml + bộ chuyển đổi thật, không còn HTML thô (I3, end-to-end)', () => {
    const html = '<div class="page-body"><figure id="x" class="image"><a href="a%20b.png"><img src="a%20b.png"/></a><figcaption>Chú thích</figcaption></figure></div>'
    const kq = chuyenDoiHtml(html, 'x', htmlSangMarkdown)
    expect(kq.markdown).not.toContain('<figure')
    expect(kq.markdown).not.toContain('<figcaption')
    expect(kq.markdown).toContain('![](a%20b.png)')
    expect(kq.media).toEqual([{ token: 'a%20b.png', dich: 'a b.png' }])
  })
})
