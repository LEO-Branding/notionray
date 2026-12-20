import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import {
  chuyenDoi,
  dungApp,
  taoTrang,
  xoaTrangMem,
  VID,
  HANG_DUB,
  trangBang,
  trangDub,
  hashCua,
  manifestDub,
  donDungApp,
} from './agentTasks.fixture.js'

describe('agent_tasks — hàng đợi cho worker', () => {
  let app: Awaited<ReturnType<typeof dungApp>>['app']
  let hocuspocus: Awaited<ReturnType<typeof dungApp>>['hocuspocus']
  let coKeyAlice: Awaited<ReturnType<typeof dungApp>>['coKeyAlice']
  let coKeyBob: Awaited<ReturnType<typeof dungApp>>['coKeyBob']
  let store: Awaited<ReturnType<typeof dungApp>>['store']

  beforeEach(async () => {
    ;({ app, hocuspocus, coKeyAlice, coKeyBob, store } = await dungApp())
  })
  afterEach(donDungApp)

  const manifestMd = (ids: string[], giong = 'alloy') => '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
    videoId: 'dQw4w9WgXcQ', giong, taoLuc: '2026-09-21T00:00:00.000Z',
    files: ids.map((id) => ({ id, url: '/api/files/' + id, ms: 1000 })),
    segments: [{ i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000 }],
  }) + '\n```\n'
  const taoTaskLongTieng = async (pageIdCoSan?: string, giong = 'alloy') => {
    const pageId = pageIdCoSan ?? await taoTrang(app, coKeyAlice, 'Nội dung mồi')
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong } }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })
    return { pageId, id: id as string }
  }
  const xong = (id: string, markdown: string) => app.request(`/api/agent/tasks/${id}/xong`, {
    method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' }, body: JSON.stringify({ markdown }),
  })

  it('401 khi thiếu key', async () => {
    const res = await app.request('/api/agent/tasks')
    expect(res.status).toBe(401)
  })

  it('POST tạo task cho trang sống → 201 {id}; trang không tồn tại → 404', async () => {
    const pageId = await taoTrang(app, coKeyAlice)
    const res = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'Viết một bài blog' }),
    })
    expect(res.status).toBe(201)
    const { id } = await res.json()
    expect(typeof id).toBe('string')

    const res404 = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId: 'khong-co', prompt: 'x' }),
    })
    expect(res404.status).toBe(404)
  })

  it('prompt rỗng hoặc quá 24.000 ký tự → 400', async () => {
    const pageId = await taoTrang(app, coKeyAlice)
    const taoTask = (prompt: string) => app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt }),
    })
    expect((await taoTask('')).status).toBe(400)
    expect((await taoTask('a'.repeat(24_001))).status).toBe(400)
    expect((await taoTask('a'.repeat(24_000))).status).toBe(201)
  })

  it('POST phu_de: duLieu hợp lệ → 201, GET trả duLieu (url CHUẨN HOÁ về watch?v=<id>); videoId lệch url → 400', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const duLieuNhap = { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }
    const duLieuLuu = { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }
    const res = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'phu_de', pageId, duLieu: duLieuNhap }),
    })
    expect(res.status).toBe(201)
    const { id } = await res.json()
    const doc = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(doc.task).toMatchObject({ loai: 'phu_de', prompt: '', duLieu: duLieuLuu })
    const cho = await (await app.request('/api/agent/tasks?trangThai=cho', { headers: coKeyAlice })).json()
    expect(cho.tasks[0].duLieu).toEqual(duLieuLuu)
    const xau = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'phu_de', pageId, duLieu: { ...duLieuNhap, videoId: 'AAAAAAAAAAA' } }),
    })
    expect(xau.status).toBe(400)
  })

  it('POST long_tieng: giong ngoài whitelist → 400; viet_bai vẫn trả duLieu null', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const xau = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'long_tieng', pageId, duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'robot' } }),
    })
    expect(xau.status).toBe(400)
    const cu = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })
    const { id } = await cu.json()
    const doc = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(doc.task.duLieu).toBeNull()
  })

  it('POST long_tieng: giọng local còn trong bảng → 201; đã bị xoá → 400 giong_local_khong_con, không tạo task', async () => {
    const { app, coKeyAlice, store } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const giong = 'local:mai-anh-7f3k'
    const tao = () => app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'long_tieng', pageId, duLieu: { videoId: 'dQw4w9WgXcQ', giong } }),
    })
    const truoc = store.tasks.size
    const mat = await tao()
    expect(mat.status).toBe(400)
    expect(await mat.json()).toEqual({ error: 'giong_local_khong_con' })
    expect(store.tasks.size).toBe(truoc)
    store.giongLocal.add(giong)
    expect((await tao()).status).toBe(201)
    expect(store.tasks.size).toBe(truoc + 1)
  })

  it('POST long_tieng: giọng CapCut không tra bảng giong_local', async () => {
    const { app, coKeyAlice, store } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const res = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'long_tieng', pageId, duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } }),
    })
    expect(res.status).toBe(201)
    expect(store.daHoiGiongLocal).toEqual([])
  })

  it('POST long_tieng: duLieu hợp lệ → 201, GET trả duLieu.videoId/giong (round-trip, mirror phu_de)', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const duLieu = { videoId: 'dQw4w9WgXcQ', giong: 'alloy' }
    const res = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'long_tieng', pageId, duLieu }),
    })
    expect(res.status).toBe(201)
    const { id } = await res.json()
    const doc = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(doc.task).toMatchObject({ loai: 'long_tieng', prompt: '', duLieu })
    expect(doc.task.duLieu.videoId).toBe(duLieu.videoId)
    expect(doc.task.duLieu.giong).toBe(duLieu.giong)
    const cho = await (await app.request('/api/agent/tasks?trangThai=cho', { headers: coKeyAlice })).json()
    expect(cho.tasks[0].duLieu).toEqual(duLieu)
  })

  it('GET ?trangThai=cho: admin thấy task chờ của mọi owner (worker dùng một key admin)', async () => {
    const pageIdAlice = await taoTrang(app, coKeyAlice)
    const pageIdBob = await taoTrang(app, coKeyBob)
    await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId: pageIdAlice, prompt: 'của alice' }),
    })
    await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyBob, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId: pageIdBob, prompt: 'của bob' }),
    })
    const res = await app.request('/api/agent/tasks?trangThai=cho', { headers: coKeyAlice })
    expect(res.status).toBe(200)
    const { tasks } = await res.json()
    expect(tasks.map((t: { prompt: string }) => t.prompt).sort()).toEqual(['của alice', 'của bob'])

    // thiếu/khác trangThai → 400
    expect((await app.request('/api/agent/tasks', { headers: coKeyAlice })).status).toBe(400)
    expect((await app.request('/api/agent/tasks?trangThai=xong', { headers: coKeyAlice })).status).toBe(400)
  })

  it('nhan: lần đầu 200, lần hai 409 da_nhan (claim atomic)', async () => {
    const pageId = await taoTrang(app, coKeyAlice)
    const res1 = await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })
    const { id } = await res1.json()

    const nhan1 = await app.request(`/api/agent/tasks/${id}/nhan`, {
      method: 'POST', headers: coKeyAlice,
    })
    expect(nhan1.status).toBe(200)

    const nhan2 = await app.request(`/api/agent/tasks/${id}/nhan`, {
      method: 'POST', headers: coKeyAlice,
    })
    expect(nhan2.status).toBe(409)
    expect(await nhan2.json()).toEqual({ error: 'da_nhan' })
  })

  it('xong khi task chưa nhan → 409 sai_trang_thai', async () => {
    const pageId = await taoTrang(app, coKeyAlice)
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()

    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Kết quả' }),
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'sai_trang_thai' })
  })

  // viet_bai replaces instead (describe 'xong viet_bai'); phu_de keeps the append path.
  it('xong: markdown được APPEND vào trang (đọc lại qua GET pages/:id thấy nội dung cũ + mới), task thành xong', async () => {
    const pageId = await taoTrang(app, coKeyAlice, 'Nội dung mồi')
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'phu_de', pageId, duLieu: { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' } }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })

    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Nội dung do worker viết' }),
    })
    expect(res.status).toBe(200)

    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toContain('Nội dung mồi')
    expect(doc.markdown).toContain('Nội dung do worker viết')

    const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(task.task.trangThai).toBe('xong')
  })

  // Chống TOCTOU: kiểm-'dang_chay'-rồi-ghi (cũ) hở khoảng trống giữa lúc kiểm
  // và lúc ghiDoc xong — một lượt /xong THỨ HAI (vd worker retry vì timeout
  // dù lượt đầu còn đang chạy) đi qua cùng nhánh và append TRÙNG. Chuyển trạng
  // thái ATOMIC 'dang_chay'→'xong' TRƯỚC khi ghi biến đường này thành
  // single-writer: lượt hai phải thấy 409, và nội dung markdown lượt MỘT chỉ
  // xuất hiện ĐÚNG MỘT LẦN trong trang.
  it('xong gọi lần hai (task đã xong) → 409 sai_trang_thai, KHÔNG append trùng', async () => {
    const pageId = await taoTrang(app, coKeyAlice, 'Nội dung mồi')
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })

    const xongBody = (markdown: string) => ({
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown }),
    })
    const res1 = await app.request(`/api/agent/tasks/${id}/xong`, xongBody('Kết quả duy nhất'))
    expect(res1.status).toBe(200)
    const res2 = await app.request(`/api/agent/tasks/${id}/xong`, xongBody('Kết quả duy nhất'))
    expect(res2.status).toBe(409)
    expect(await res2.json()).toEqual({ error: 'sai_trang_thai' })

    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    const soLanXuatHien = doc.markdown.split('Kết quả duy nhất').length - 1
    expect(soLanXuatHien).toBe(1)
  })

  // Trang có thể bị xoá SAU khi task đã tạo (và đã nhan) — append vào doc mồ
  // côi vẫn "thành công" về mặt kỹ thuật nếu không kiểm tường minh, khớp khuôn
  // liveness của agentApi.ts (404 not_found khi trang không sống).
  it('xong khi trang đã bị xoá → 404 not_found, task thành loi trang_da_xoa', async () => {
    const pageId = await taoTrang(app, coKeyAlice)
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })
    await xoaTrangMem(hocuspocus, 'alice', pageId)

    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Kết quả' }),
    })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })

    const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(task.task.trangThai).toBe('loi')
    expect(task.task.loi).toBe('trang_da_xoa')
  })

  it('xong: markdown vượt 1 MiB → 413 payload_too_large', async () => {
    const pageId = await taoTrang(app, coKeyAlice)
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })

    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'a'.repeat(1024 * 1024 + 1) }),
    })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'payload_too_large' })
  })

  it('loi: ghi thongBao, task thành loi', async () => {
    const pageId = await taoTrang(app, coKeyAlice)
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })

    const res = await app.request(`/api/agent/tasks/${id}/loi`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ thongBao: 'LLM timeout' }),
    })
    expect(res.status).toBe(200)

    const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(task.task.trangThai).toBe('loi')
    expect(task.task.loi).toBe('LLM timeout')

    // Lỗi do CHÍNH worker báo là phán quyết cuối: /xong tới sau không được
    // lật lại (khác với lỗi do job quét treo gán — xem describe quét treo ở `agentTasks.suCo.test.ts`).
    const resXong = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'kết quả tới muộn' }),
    })
    expect(resXong.status).toBe(409)
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).not.toContain('kết quả tới muộn')
  })

  it('xong long_tieng: ghi file_refs (nguon xong, videoId/giong từ du_lieu, taskId)', async () => {
    store.files.add('f1'); store.files.add('f2')
    const { pageId, id } = await taoTaskLongTieng()
    expect((await xong(id, manifestMd(['f1', 'f2']))).status).toBe(200)
    expect(store.refs.map((r) => [r.fileId, r.pageId, r.taskId, r.videoId, r.giong]))
      .toEqual([['f1', pageId, id, 'dQw4w9WgXcQ', 'alloy'], ['f2', pageId, id, 'dQw4w9WgXcQ', 'alloy']])
  })

  it('xong long_tieng với id file lạ → task lật loi=file_khong_ton_tai và 400, không ghi refs, không append', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    const res = await xong(id, manifestMd(['f1', 'khong-co']))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'file_khong_ton_tai' })
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'file_khong_ton_tai' })
    expect(store.refs).toEqual([])
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).not.toContain('dubtrack')
  })

  // Manifest thiếu `segments` là thứ bundle KHÔNG parse nổi.
  // Nếu `/xong` nhận nó, `thayDubtrackUpdate` không thấy khối trùng nên APPEND,
  // rồi bước đồng bộ (parse bằng `docDubtrack` của bundle) thấy trang không có
  // file nào và xoá sạch ref vừa ghi. Chặn ngay ở cửa, cùng mã lỗi sẵn có.
  it('xong long_tieng: manifest thiếu segments → 400 file_khong_ton_tai, không ghi ref, trang không đổi', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    const thieu = '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
      videoId: 'dQw4w9WgXcQ', giong: 'alloy', taoLuc: '2026-09-21T00:00:00.000Z',
      files: [{ id: 'f1', url: '/api/files/f1', ms: 1000 }],
    }) + '\n```\n'
    const res = await xong(id, thieu)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'file_khong_ton_tai' })
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'file_khong_ton_tai' })
    expect(store.refs).toEqual([])
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).not.toContain('dubtrack')
  })

  // Ref có sẵn do GC ghi (`nguon: 'quet'`,
  // `task_id: NULL`). `ghiFileRefs` không được đụng vào nó, và rollback theo
  // task id không được cuốn nó đi — nếu không, một trang đang hiện file vẫn
  // mất ref và audio chết sau 30 ngày.
  it('xong long_tieng: ref do GC ghi (taskId null) sống sót cả ghiFileRefs lẫn rollback store_failed', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    store.refs.push({ fileId: 'f1', pageId, taskId: null, videoId: null, giong: null })
    const hong = new Y.Doc()
    hong.getXmlFragment('document-store').insert(0, [new Y.XmlText('hỏng')])
    store.docs.set(`alice/page:${pageId}`, Y.encodeStateAsUpdate(hong))
    expect((await xong(id, manifestMd(['f1']))).status).toBe(503)
    expect(store.refs).toEqual([{ fileId: 'f1', pageId, taskId: null, videoId: null, giong: null }])
  })

  it('xong long_tieng không có fence dubtrack → cũng 400 file_khong_ton_tai', async () => {
    const { id } = await taoTaskLongTieng()
    expect((await xong(id, '## Lồng tiếng\n\nkhông có fence\n')).status).toBe(400)
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'file_khong_ton_tai' })
  })

  it('task đã bị quét treo lật loi trước khi /xong tới với id lạ → giữ nguyên loi của job quét, vẫn 400', async () => {
    const { id } = await taoTaskLongTieng()
    Object.assign(store.tasks.get(id)!, { trangThai: 'loi', loi: 'Flywheel không phản hồi' })
    const res = await xong(id, manifestMd(['khong-co']))
    expect(res.status).toBe(400)
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'Flywheel không phản hồi' })
  })

  it('xong long_tieng: ghiDoc hỏng → store_failed VÀ refs của task bị xoá', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    // Corrupt the page root so suaNoiDungUpdate throws "fragment gốc không phải blockGroup".
    const hong = new Y.Doc()
    hong.getXmlFragment('document-store').insert(0, [new Y.XmlText('hỏng')])
    store.docs.set(`alice/page:${pageId}`, Y.encodeStateAsUpdate(hong))
    const res = await xong(id, manifestMd(['f1']))
    expect(res.status).toBe(503)
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'store_failed' })
    expect(store.refs).toEqual([])
  })

  // Lượt re-dub trúng dedupe sha256 nhận lại CÙNG
  // file id. `ghiFileRefs` không được dời `task_id` của hàng đã có sang task
  // mới — nếu dời, rollback `store_failed` sẽ xoá mất ref mà trang VẪN hiện,
  // và vì `updated_at` của trang không đổi nên GC tăng dần không bao giờ suy
  // lại ref đó: file sống bị dọn sau 30 ngày.
  it('xong long_tieng lần hai trúng dedupe (cùng file id) rồi ghiDoc hỏng → 503 nhưng ref hợp lệ CÒN NGUYÊN', async () => {
    store.files.add('f1')
    const { pageId, id: t1 } = await taoTaskLongTieng()
    expect((await xong(t1, manifestMd(['f1']))).status).toBe(200)
    expect(store.refs.map((r) => [r.fileId, r.taskId])).toEqual([['f1', t1]])
    // Trang vẫn tham chiếu f1; làm hỏng gốc doc để ghiDoc của lượt HAI ném.
    const hong = new Y.Doc()
    hong.getXmlFragment('document-store').insert(0, [new Y.XmlText('hỏng')])
    store.docs.set(`alice/page:${pageId}`, Y.encodeStateAsUpdate(hong))
    const t2 = await taoTaskLongTieng(pageId)
    const res = await xong(t2.id, manifestMd(['f1']))
    expect(res.status).toBe(503)
    expect(store.tasks.get(t2.id)).toMatchObject({ trangThai: 'loi', loi: 'store_failed' })
    expect(store.refs.map((r) => [r.fileId, r.taskId])).toEqual([['f1', t1]])
  })

  it('xong long_tieng: manifest liệt kê cùng một file hai lần → 200, một ref (không đếm trùng)', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    expect((await xong(id, manifestMd(['f1', 'f1']))).status).toBe(200)
    expect(store.refs).toEqual([{ fileId: 'f1', owner: 'alice', pageId, taskId: id, videoId: 'dQw4w9WgXcQ', giong: 'alloy', bangHash: null }])
  })

  // `ghiFileRefs` phải nằm TRONG try của ghiDoc,
  // không phải bước tách rời — một throw ở Postgres lúc ghi ref không được lọt
  // ra khỏi handler, nếu không task kẹt VĨNH VIỄN ở 'xong' với loi=null (cùng
  // lớp bug đã có test cho ghiDoc/suaNoiDungUpdate NÉM, xem `agentTasks.suCo.test.ts`).
  it('xong long_tieng: ghiFileRefs NÉM → 503 store_failed, task thành loi, KHÔNG append', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    store.loiRefs.ghi = true
    const res = await xong(id, manifestMd(['f1']))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'store_failed' })
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).not.toContain('dubtrack')
  })

  // Nhánh rollback (`xoaFileRefsTheoTask`) phải
  // best-effort — nếu CHÍNH nó ném (Postgres hỏng hai lần liên tiếp), CAS
  // `store_failed` bên dưới vẫn phải chạy, không được để throw đó lọt ra và
  // làm worker nhận response khác 503/store_failed.
  it('xong long_tieng: ghiDoc hỏng VÀ xoaFileRefsTheoTask cũng NÉM khi rollback → vẫn 503 store_failed', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    const hong = new Y.Doc()
    hong.getXmlFragment('document-store').insert(0, [new Y.XmlText('hỏng')])
    store.docs.set(`alice/page:${pageId}`, Y.encodeStateAsUpdate(hong))
    store.loiRefs.xoa = true
    const res = await xong(id, manifestMd(['f1']))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'store_failed' })
    // Rollback đã ném nên KHÔNG dọn được — ref mồ côi còn sót lại, đúng
    // khuôn "best-effort" (nợ vận hành hiếm gặp) mô tả ở agentTasks.ts.
    expect(store.refs).toEqual([{ fileId: 'f1', owner: 'alice', pageId, taskId: id, videoId: 'dQw4w9WgXcQ', giong: 'alloy' }])
  })

  it('xong long_tieng lần hai cùng giọng → trang chỉ còn MỘT dubtrack (thay khối), giọng khác giữ', async () => {
    store.files.add('f1'); store.files.add('f2'); store.files.add('f3')
    const { pageId, id: t1 } = await taoTaskLongTieng()
    expect((await xong(t1, manifestMd(['f1']))).status).toBe(200)
    const t2 = await taoTaskLongTieng(pageId, 'nova')
    expect((await xong(t2.id, manifestMd(['f3'], 'nova'))).status).toBe(200)
    const t3 = await taoTaskLongTieng(pageId)
    expect((await xong(t3.id, manifestMd(['f2']))).status).toBe(200)
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown.match(/```dubtrack/g)).toHaveLength(2)
    expect(doc.markdown).not.toContain('/api/files/f1')
    expect(doc.markdown).toContain('/api/files/f2')
    expect(doc.markdown).toContain('/api/files/f3')

    // Fix xong long_tieng: khối alloy bị THAY (f1 → f2 qua t3) phải kéo theo
    // xoá ref f1 NGAY (đọc lại từ bytes cuối cùng của doc), không phải chờ
    // file-GC (tick 15 phút). f2/f3
    // vẫn giữ đúng taskId của lượt /xong đã ghi ra chúng.
    const refsGon = store.refs
      .map((r): [string, string | null, string | null, string | null] => [r.fileId, r.taskId, r.videoId, r.giong])
      .sort((a, b) => a[0].localeCompare(b[0]))
    expect(refsGon).toEqual([
      ['f2', t3.id, 'dQw4w9WgXcQ', 'alloy'],
      ['f3', t2.id, 'dQw4w9WgXcQ', 'nova'],
    ])
  })

  // Trang mang một khối mà bundle server KHÔNG dựng
  // được (bundle cũ hơn client — deploy-main không đẩy agent-bundle) →
  // `docThamChieuFile` trả `null`. Bước đồng bộ sau /xong phải BỎ QUA hẳn, chứ
  // không được đưa `[]` xuống `dongBoFileRefsCuaTrang`: `[]` nghĩa là xoá mọi
  // ref của trang, kể cả ref của sprite vừa ghi.
  it('xong long_tieng: trang có khối bundle không dựng được → bỏ qua đồng bộ, refs vừa ghi CÒN NGUYÊN', async () => {
    store.files.add('f1')
    const { pageId, id } = await taoTaskLongTieng()
    // Chèn một khối có nodeName ngoài schema vào gốc trang (mô phỏng loại khối
    // client mới đã ghi mà bundle server chưa biết).
    const doc = new Y.Doc()
    Y.applyUpdate(doc, store.docs.get(`alice/page:${pageId}`)!)
    const nhomGoc = doc.getXmlFragment('document-store').get(0) as Y.XmlElement
    doc.transact(() => {
      const container = new Y.XmlElement('blockContainer')
      container.insert(0, [new Y.XmlElement('khoiLaKhongTonTai')])
      nhomGoc.insert(0, [container])
    })
    store.docs.set(`alice/page:${pageId}`, Y.encodeStateAsUpdate(doc))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await xong(id, manifestMd(['f1']))
    expect(res.status).toBe(200)
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', loi: null })
    expect(store.refs.map((r) => [r.fileId, r.taskId])).toEqual([['f1', id]])
    expect(err).toHaveBeenCalledTimes(1)
    expect(err.mock.calls[0][0]).toContain('không đọc được khối của trang')
    err.mockRestore()
  })

  // Fix xong long_tieng: đồng bộ file_refs sau ghiDoc là BEST-EFFORT — doc đã
  // persist thành công rồi, một lỗi Postgres ở bước đồng bộ không được biến
  // thành store_failed (khác hẳn nhánh ghiFileRefs/ghiDoc hỏng ở trên, nơi
  // CHƯA có gì persist). Task phải đứng nguyên ở 'xong', chỉ log lỗi để vận
  // hành biết — file-GC (tick 15 phút) sẽ tự dọn ref cũ ở lượt sau.
  describe('bang_hash at /xong', () => {
    const datNoiDung = (pageId: string, markdown: string) => store.docs.set(
      `alice/page:${pageId}`, chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks(markdown), 'replace'),
    )
    const hashRefs = () => store.refs.map((r) => [r.fileId, r.bangHash ?? null])

    it('unchanged table → task and refs carry the table hash', async () => {
      store.files.add('f1')
      const pageId = await taoTrang(app, coKeyAlice, trangDub())
      const { id } = await taoTaskLongTieng(pageId)
      expect(store.tasks.get(id)?.bangHash).toBe(hashCua())
      expect((await xong(id, manifestMd(['f1']))).status).toBe(200)
      expect(hashRefs()).toEqual([['f1', hashCua()]])
    })

    it('table edited between POST and /xong → refs NULL (never shared)', async () => {
      store.files.add('f1')
      const pageId = await taoTrang(app, coKeyAlice, trangDub())
      const { id } = await taoTaskLongTieng(pageId)
      datNoiDung(pageId, trangDub('Chào bạn'))
      const info = vi.spyOn(console, 'info').mockImplementation(() => {})
      expect((await xong(id, manifestMd(['f1']))).status).toBe(200)
      expect(hashRefs()).toEqual([['f1', null]])
      expect(info.mock.calls.map((c) => c[0])).toContain('[agent-tasks] subtitle table changed before /xong, dubbing not shared')
      info.mockRestore()
    })

    it('re-dub hitting the sha256 dedupe after a table change → hash overwritten', async () => {
      store.files.add('f1')
      const pageId = await taoTrang(app, coKeyAlice, trangDub())
      const t1 = await taoTaskLongTieng(pageId)
      expect((await xong(t1.id, manifestMd(['f1']))).status).toBe(200)
      datNoiDung(pageId, trangDub('Chào bạn', manifestMd(['f1'])))
      const t2 = await taoTaskLongTieng(pageId)
      expect((await xong(t2.id, manifestMd(['f1']))).status).toBe(200)
      expect(hashRefs()).toEqual([['f1', hashCua('Chào bạn')]])
    })

    it('hash write throws → still 200, task xong', async () => {
      store.files.add('f1')
      const pageId = await taoTrang(app, coKeyAlice, trangDub())
      const { id } = await taoTaskLongTieng(pageId)
      store.loiRefs.hash = true
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      expect((await xong(id, manifestMd(['f1']))).status).toBe(200)
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', loi: null })
      expect(err).toHaveBeenCalledTimes(1)
      err.mockRestore()
    })

    it('task created before the hash existed → refs NULL', async () => {
      store.files.add('f1')
      const pageId = await taoTrang(app, coKeyAlice, trangDub())
      const { id } = await taoTaskLongTieng(pageId)
      Object.assign(store.tasks.get(id)!, { bangHash: null })
      expect((await xong(id, manifestMd(['f1']))).status).toBe(200)
      expect(hashRefs()).toEqual([['f1', null]])
    })
  })

  describe('reuse at POST', () => {
    const taoLongTieng = async (pageId: string, giong = 'alloy', key = coKeyAlice) => {
      const res = await app.request('/api/agent/tasks', {
        method: 'POST', headers: { ...key, 'content-type': 'application/json' },
        body: JSON.stringify({ loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: VID, giong } }),
      })
      expect(res.status).toBe(201)
      return (await res.json()).id as string
    }
    /** Page A dubbed by the worker with `f1`; its refs carry the hash of `trangDub()`. */
    const dubTrangA = async (manifest = manifestDub(['f1'])) => {
      store.files.add('f1')
      const pageA = await taoTrang(app, coKeyAlice, trangDub())
      const { id } = await taoTaskLongTieng(pageA)
      expect((await xong(id, manifest)).status).toBe(200)
      return pageA
    }
    const markdownCua = async (pageId: string) =>
      (await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()).markdown as string
    const chayWorker = async (pageId: string, giong = 'alloy', key = coKeyAlice) => {
      const id = await taoLongTieng(pageId, giong, key)
      expect(store.tasks.get(id)?.trangThai).toBe('cho')
      return id
    }

    it('same video, voice and table on page B → xong at once without the worker; B shows A\'s files; refs carry the hash', async () => {
      const pageA = await dubTrangA()
      const pageB = await taoTrang(app, coKeyAlice, trangDub())
      const info = vi.spyOn(console, 'info').mockImplementation(() => {})
      const id = await taoLongTieng(pageB)
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', loi: null, bangHash: hashCua(), dungLaiTu: pageA })
      expect(info).toHaveBeenCalledTimes(1)
      info.mockRestore()
      const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
      expect(task.task.trangThai).toBe('xong')
      const cho = await (await app.request('/api/agent/tasks?trangThai=cho', { headers: coKeyAlice })).json()
      expect(cho.tasks).toEqual([])
      const md = await markdownCua(pageB)
      expect(md.match(/```dubtrack/g)).toHaveLength(1)
      expect(md).toContain('/api/files/f1')
      expect(store.refs.filter((r) => r.pageId === pageB).map((r) => [r.fileId, r.taskId, r.bangHash]))
        .toEqual([['f1', id, hashCua()]])
      expect(store.daThay).toEqual(['f1'])
    })

    it('source dub from the old pipeline (phienBan absent) → worker, not reused', async () => {
      await dubTrangA(manifestDub(['f1'], 'alloy', undefined, null))
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('source dub with phienBan 1 → worker, not reused', async () => {
      await dubTrangA(manifestDub(['f1'], 'alloy', undefined, 1))
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('source dub with phienBan 2 (sprite offsets drift) → worker, not reused', async () => {
      await dubTrangA(manifestDub(['f1'], 'alloy', undefined, 2))
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('a later pipeline (phienBan 4) is reused too', async () => {
      const pageA = await dubTrangA(manifestDub(['f1'], 'alloy', undefined, 4))
      const id = await taoLongTieng(await taoTrang(app, coKeyAlice, trangDub()))
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', dungLaiTu: pageA })
    })

    it('newest candidate from the old pipeline, older one current → the older one is reused', async () => {
      const pageA1 = await dubTrangA()
      const pageA2 = await taoTrang(app, coKeyAlice, trangDub())
      expect(store.tasks.get(await taoLongTieng(pageA2))?.trangThai).toBe('xong')
      // Same files as its refs, so only the version tells A2 apart from a usable source.
      store.docs.set(`alice/page:${pageA2}`, chuyenDoi.suaNoiDungUpdate(
        null, chuyenDoi.markdownToBlocks(trangDub('Xin chào', manifestDub(['f1'], 'alloy', undefined, null))), 'replace'))
      const id = await taoLongTieng(await taoTrang(app, coKeyAlice, trangDub()))
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', dungLaiTu: pageA1 })
    })

    it('segment batDauMs equal to the row start → reused', async () => {
      await dubTrangA(manifestDub(['f1'], 'alloy', 0))
      const id = await taoLongTieng(await taoTrang(app, coKeyAlice, trangDub()))
      expect(store.tasks.get(id)?.trangThai).toBe('xong')
    })

    it('B already has a same-voice dubtrack → replaced, still one block', async () => {
      await dubTrangA()
      store.files.add('f5')
      const pageB = await taoTrang(app, coKeyAlice, trangDub('Xin chào', manifestDub(['f5'])))
      expect(store.tasks.get(await taoLongTieng(pageB))?.trangThai).toBe('xong')
      const md = await markdownCua(pageB)
      expect(md.match(/```dubtrack/g)).toHaveLength(1)
      expect(md).toContain('/api/files/f1')
      expect(md).not.toContain('/api/files/f5')
    })

    it('other voice → worker', async () => {
      await dubTrangA()
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()), 'nova')
    })

    it('table differs by one Vietnamese cell, one time, or an extra row → worker', async () => {
      await dubTrangA()
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub('Chào bạn')))
      await chayWorker(await taoTrang(app, coKeyAlice, trangBang(['| 00:00.0–00:04.3 | Hello | Xin chào |', HANG_DUB[1]])))
      await chayWorker(await taoTrang(app, coKeyAlice, trangBang([...HANG_DUB, '| 00:06.0–00:07.0 | More | Thêm |'])))
    })

    it('same page re-dub → worker', async () => {
      await chayWorker(await dubTrangA())
    })

    it('source file deleted → worker', async () => {
      await dubTrangA()
      store.files.delete('f1')
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('source block files differ from its refs → worker', async () => {
      const pageA = await dubTrangA()
      store.files.add('f9')
      store.refs.push({ fileId: 'f9', owner: 'alice', pageId: pageA, taskId: null, videoId: VID, giong: 'alloy', bangHash: hashCua() })
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('segment batDauMs differs from the row start → worker', async () => {
      await dubTrangA(manifestDub(['f1'], 'alloy', 999))
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('other owner with the same table → worker', async () => {
      await dubTrangA()
      await chayWorker(await taoTrang(app, coKeyBob, trangDub()), 'alloy', coKeyBob)
    })

    it('newest candidate broken, older one valid → the older one is reused', async () => {
      const pageA1 = await dubTrangA()
      const pageA2 = await taoTrang(app, coKeyAlice, trangDub())
      expect(store.tasks.get(await taoLongTieng(pageA2))?.trangThai).toBe('xong')
      store.docs.set(`alice/page:${pageA2}`, chuyenDoi.suaNoiDungUpdate(
        null, chuyenDoi.markdownToBlocks(trangDub('Xin chào', manifestDub(['f1'], 'alloy', 999))), 'replace'))
      const id = await taoLongTieng(await taoTrang(app, coKeyAlice, trangDub()))
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', dungLaiTu: pageA1 })
    })

    it('source page with two same-voice dubtracks → judged by the last one', async () => {
      const pageA = await dubTrangA()
      store.files.add('f2')
      store.docs.set(`alice/page:${pageA}`, chuyenDoi.suaNoiDungUpdate(
        null, chuyenDoi.markdownToBlocks(trangDub('Xin chào', manifestDub(['f1']) + '\n' + manifestDub(['f2']))), 'replace'))
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    const thayManifestA = (pageA: string, manifest: string) => store.docs.set(`alice/page:${pageA}`,
      chuyenDoi.suaNoiDungUpdate(null, chuyenDoi.markdownToBlocks(trangDub('Xin chào', manifest)), 'replace'))

    it('source block lists other files than its refs, same count → worker', async () => {
      const pageA = await dubTrangA()
      store.files.add('f2')
      thayManifestA(pageA, manifestDub(['f2']))
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('segment index past the new table → worker', async () => {
      const pageA = await dubTrangA()
      thayManifestA(pageA, manifestDub(['f1']).replace('"i":0', '"i":5'))
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
    })

    it('write throws (Postgres) → 201, task loi store_failed, not left dang_chay', async () => {
      await dubTrangA()
      const pageB = await taoTrang(app, coKeyAlice, trangDub())
      store.loiRefs.loc = true
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      const id = await taoLongTieng(pageB)
      expect(store.tasks.get(id)).toMatchObject({ trangThai: 'loi', loi: 'store_failed' })
      expect(err.mock.calls.map((c) => c[0])).toContain('[agent-tasks] long_tieng reuse threw')
      err.mockRestore()
    })

    it('lookup throws → worker, logged', async () => {
      await dubTrangA()
      store.loiRefs.tra = true
      const err = vi.spyOn(console, 'error').mockImplementation(() => {})
      await chayWorker(await taoTrang(app, coKeyAlice, trangDub()))
      expect(err).toHaveBeenCalledTimes(1)
      expect(err.mock.calls[0][0]).toContain('shared dub lookup failed')
      err.mockRestore()
    })

    it('page B without a subtitle table → worker, no hash', async () => {
      await dubTrangA()
      const id = await chayWorker(await taoTrang(app, coKeyAlice, trangBang([]).split('| Thời gian')[0]))
      expect(store.tasks.get(id)?.bangHash).toBeNull()
    })
  })

  it('xong long_tieng: dongBoFileRefsCuaTrang ném SAU khi ghiDoc thành công → vẫn 200, task vẫn xong', async () => {
    store.files.add('f1')
    const { id } = await taoTaskLongTieng()
    store.loiRefs.dongBo = true
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await xong(id, manifestMd(['f1']))
    expect(res.status).toBe(200)
    expect(store.tasks.get(id)).toMatchObject({ trangThai: 'xong', loi: null })
    expect(err).toHaveBeenCalledTimes(1)
    err.mockRestore()
  })
})
