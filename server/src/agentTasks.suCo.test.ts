import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOI_CHUA_NHAN, LOI_QUET_TREO } from './db.js'
import {
  dungApp,
  taoTrang,
  VID,
  trangDub,
  manifestDub,
  donDungApp,
  type HongTuyChon,
} from './agentTasks.fixture.js'

// Tách riêng, KHÔNG dùng beforeEach dùng chung (`agentTasks.test.ts`): ca này cần cấu hình app khác
// (storeHong bật SAU khi task đã tạo), giống mẫu `khongCoBundle` của
// agentApi.test.ts. Gọi dungApp() một lần nữa bên trong beforeEach dùng chung
// sẽ ghi đè `collabServer`/`dir` module-level và làm rò server đầu tiên —
// đúng bẫy agentApi.test.ts:318-320 cấm đích danh.
describe('agent_tasks — xong khi persist hỏng', () => {
  afterEach(donDungApp)

  it('xong mà persist hỏng (mô phỏng storeDocument gãy) → 503 store_failed và task thành loi', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const pageId = await taoTrang(app, coKeyAlice)
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })

    hong.storeHong = true
    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Kết quả' }),
    })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })

    const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(task.task.trangThai).toBe('loi')
    expect(task.task.loi).toBe('store_failed')
  })

  it('reuse at POST whose markdownToBlocks throws → 201, loi store_failed', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice, store } = await dungApp(hong)
    store.files.add('f1')
    const taoTask = async (pageId: string) => (await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: VID, giong: 'alloy' } }),
    })).json()).id as string
    const tA = await taoTask(await taoTrang(app, coKeyAlice, trangDub()))
    await app.request(`/api/agent/tasks/${tA}/nhan`, { method: 'POST', headers: coKeyAlice })
    expect((await app.request(`/api/agent/tasks/${tA}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' }, body: JSON.stringify({ markdown: manifestDub(['f1']) }),
    })).status).toBe(200)
    const pageB = await taoTrang(app, coKeyAlice, trangDub())

    hong.markdownNem = true
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tB = await taoTask(pageB)
    expect(store.tasks.get(tB)).toMatchObject({ trangThai: 'loi', loi: 'store_failed', dungLaiTu: expect.any(String) })
    err.mockRestore()
  })

  it('reuse at POST whose page write fails → loi store_failed, B\'s refs removed, no worker fallback', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice, store } = await dungApp(hong)
    store.files.add('f1')
    const taoTask = async (pageId: string) => (await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: VID, giong: 'alloy' } }),
    })).json()).id as string
    const tA = await taoTask(await taoTrang(app, coKeyAlice, trangDub()))
    await app.request(`/api/agent/tasks/${tA}/nhan`, { method: 'POST', headers: coKeyAlice })
    expect((await app.request(`/api/agent/tasks/${tA}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' }, body: JSON.stringify({ markdown: manifestDub(['f1']) }),
    })).status).toBe(200)
    const pageB = await taoTrang(app, coKeyAlice, trangDub())

    hong.storeHong = true
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tB = await taoTask(pageB)
    expect(store.tasks.get(tB)).toMatchObject({ trangThai: 'loi', loi: 'store_failed' })
    expect(store.refs.filter((r) => r.pageId === pageB)).toEqual([])
    expect(err.mock.calls.some(([m, chiTiet]) => m === '[agent-tasks] long_tieng reuse failed'
      && (chiTiet as { ma: string }).ma === 'store_failed')).toBe(true)
    err.mockRestore()
  })

  // Ca `storeHong` ở trên chỉ phủ đường ghi trả `false` SẠCH (Hocuspocus nuốt
  // lỗi trong hook store). Hai ca dưới phủ đường NÉM: `taoGhiDoc` (agentApi.ts)
  // không bắt lỗi từ callback, nên throw lọt thẳng ra khỏi handler. Không bắt
  // thì task đã CAS sang 'xong' nằm lại vĩnh viễn với `loi = null` —
  // `quetTaskTreo` chỉ quét 'cho'/'dang_chay' nên không ai dọn — và client poll
  // thấy 'xong' rồi báo "Agent đã viết xong" trong khi trang trống trơn.
  it('xong mà suaNoiDungUpdate NÉM → 503 store_failed, task thành loi (không kẹt ở xong)', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const pageId = await taoTrang(app, coKeyAlice)
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })

    hong.suaNoiDungNem = true
    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Kết quả' }),
    })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'store_failed' })

    hong.suaNoiDungNem = false
    const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(task.task.trangThai).toBe('loi')
    expect(task.task.loi).toBe('store_failed')
  })

  it('xong mà markdownToBlocks NÉM → 400 invalid_body, task VẪN ở dang_chay (chưa bị tiêu)', async () => {
    const hong: HongTuyChon = {}
    const { app, coKeyAlice } = await dungApp(hong)
    const pageId = await taoTrang(app, coKeyAlice)
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })

    hong.markdownNem = true
    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Kết quả' }),
    })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_body' })

    // Trạng thái CHƯA bị tiêu: worker gửi lại được sau khi sửa markdown.
    hong.markdownNem = false
    const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(task.task.trangThai).toBe('dang_chay')
    expect(task.task.loi).toBe(null)
  })
})

// Task 'cho' không ai `/nhan` mãi (worker
// không poll được/đã tắt hẳn) không được kẹt hàng đợi vĩnh viễn — mở rộng
// quét treo sang cả nhóm 'cho', độc lập với nhóm 'dang_chay' hiện có. Tách
// describe riêng vì cần `quetTaskTreo` từ `dungApp()`, không dùng chung
// beforeEach của describe đầu `agentTasks.test.ts` (chỉ destructure app/hocuspocus/keys).
describe('agent_tasks — quét task treo (quetTaskTreo)', () => {
  afterEach(donDungApp)

  it('task cho quá phutCho phút → loi "Chưa có worker nhận việc"; task cho còn mới không đụng', async () => {
    const { app, coKeyAlice, tasks, quetTaskTreo } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const { id: idCu } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'việc cũ' }),
    })).json()
    const { id: idMoi } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'việc mới' }),
    })).json()
    // Giả lập task cũ được tạo cách đây 61 phút — vượt trần phutCho=60.
    const taskCu = tasks.get(idCu)
    expect(taskCu).toBeDefined()
    taskCu!.createdAt = new Date(Date.now() - 61 * 60_000).toISOString()

    const dem = await quetTaskTreo(30, 60)
    expect(dem).toBe(1)

    const resCu = await (await app.request(`/api/agent/tasks/${idCu}`, { headers: coKeyAlice })).json()
    expect(resCu.task.trangThai).toBe('loi')
    expect(resCu.task.loi).toBe('Chưa có worker nhận việc')

    const resMoi = await (await app.request(`/api/agent/tasks/${idMoi}`, { headers: coKeyAlice })).json()
    expect(resMoi.task.trangThai).toBe('cho')
  })

  // Phán quyết "Worker không phản hồi" của job quét là PHỎNG ĐOÁN theo TTL,
  // không phải lời worker. Một task lồng tiếng video dài vẫn có thể về đích
  // sau 90 phút; nếu /xong lúc đó bị 409 (mà worker coi 409 là
  // thành công) thì kết quả mất ở cả hai phía mà không ai biết.
  it('task bị quét treo rồi worker vẫn /xong → 200, append vào trang, task thành xong', async () => {
    const { app, coKeyAlice, tasks, quetTaskTreo } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice, 'Nội dung mồi')
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: coKeyAlice })
    tasks.get(id)!.claimedAt = new Date(Date.now() - 31 * 60_000).toISOString()
    expect(await quetTaskTreo(30, 60)).toBe(1)
    expect(tasks.get(id)!.trangThai).toBe('loi')

    const res = await app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'Kết quả về muộn' }),
    })
    expect(res.status).toBe(200)

    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toContain('Kết quả về muộn')
    const task = await (await app.request(`/api/agent/tasks/${id}`, { headers: coKeyAlice })).json()
    expect(task.task.trangThai).toBe('xong')
    expect(task.task.loi).toBeNull()
  })
})

// A new `viet_bai` task is pushed to the workflow worker in the background; the
// 201 never waits on it, and the other task types are never pushed.
describe('agent_tasks — /xong fence stripping and sweeper messages', () => {
  afterEach(donDungApp)

  async function taoVaNhan(app: Awaited<ReturnType<typeof dungApp>>['app'], key: Record<string, string>, pageId: string) {
    const { id } = await (await app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' },
      body: JSON.stringify({ loai: 'viet_bai', pageId, prompt: 'x' }),
    })).json()
    await app.request(`/api/agent/tasks/${id}/nhan`, { method: 'POST', headers: key })
    return id as string
  }
  const xongVoi = (app: Awaited<ReturnType<typeof dungApp>>['app'], key: Record<string, string>, id: string, markdown: string) =>
    app.request(`/api/agent/tasks/${id}/xong`, {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' }, body: JSON.stringify({ markdown }),
    })

  it.each(['markdown', 'md', ''])('a wrapping ```%s fence (two fence lines) is stripped before the write', async (nhan) => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const res = await xongVoi(app, coKeyAlice, id, `  \`\`\`${nhan}\n## Tiêu đề bài\n\nThân bài\n\`\`\`  \n`)
    expect(res.status).toBe(200)
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toContain('Tiêu đề bài')
    expect(doc.markdown).toContain('Thân bài')
    expect(doc.markdown).not.toContain('```')
  })

  it('three fence lines are left untouched', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const res = await xongVoi(app, coKeyAlice, id, '```markdown\nVí dụ\n```\n\nGiữa bài\n\n```\nmã\n```')
    expect(res.status).toBe(200)
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toContain('```markdown')
    expect(doc.markdown).toContain('Giữa bài')
  })

  it('a non-markdown language fence is kept', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    expect((await xongVoi(app, coKeyAlice, id, '```python\nprint(1)\n```')).status).toBe(200)
    const doc = await (await app.request(`/api/agent/pages/${pageId}`, { headers: coKeyAlice })).json()
    expect(doc.markdown).toContain('```python')
  })

  it('a fence wrapping nothing is rejected 400 invalid_body and leaves the task running', async () => {
    const { app, coKeyAlice, tasks } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    const res = await xongVoi(app, coKeyAlice, id, '```markdown\n\n```')
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_body' })
    expect(tasks.get(id)!.trangThai).toBe('dang_chay')
  })

  it.each(['Flywheel không phản hồi', 'Worker không phản hồi'])('/xong accepts a task the sweeper flipped to loi "%s"', async (loiQuet) => {
    const { app, coKeyAlice, tasks } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    Object.assign(tasks.get(id)!, { trangThai: 'loi', loi: loiQuet })
    expect((await xongVoi(app, coKeyAlice, id, 'Kết quả về muộn')).status).toBe(200)
    expect(tasks.get(id)).toMatchObject({ trangThai: 'xong', loi: null })
  })

  it('/xong does not reopen a task that failed for another reason', async () => {
    const { app, coKeyAlice, tasks } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    const id = await taoVaNhan(app, coKeyAlice, pageId)
    Object.assign(tasks.get(id)!, { trangThai: 'loi', loi: 'Chưa có worker nhận việc' })
    expect((await xongVoi(app, coKeyAlice, id, 'Kết quả')).status).toBe(409)
  })

  it('the sweeper texts are worker-neutral', () => {
    expect(LOI_QUET_TREO).toBe('Worker không phản hồi')
    expect(LOI_CHUA_NHAN).toBe('Chưa có worker nhận việc')
  })
})

describe('agent_tasks — task webhook on create', () => {
  afterEach(donDungApp)

  const tao = (app: Awaited<ReturnType<typeof dungApp>>['app'], key: Record<string, string>, body: unknown) =>
    app.request('/api/agent/tasks', {
      method: 'POST', headers: { ...key, 'content-type': 'application/json' }, body: JSON.stringify(body),
    })

  it('viet_bai → guiNen(id) once, after the task row exists', async () => {
    const goi: { id: string; coHang: boolean }[] = []
    let tasksRef: Awaited<ReturnType<typeof dungApp>>['tasks'] | null = null
    const { app, coKeyAlice, tasks } = await dungApp({}, {
      guiNen: (id) => { goi.push({ id, coHang: tasksRef?.has(id) ?? false }) },
    })
    tasksRef = tasks
    const pageId = await taoTrang(app, coKeyAlice)
    const res = await tao(app, coKeyAlice, { loai: 'viet_bai', pageId, prompt: 'Viết bài' })
    expect(res.status).toBe(201)
    const { id } = await res.json()
    expect(goi).toEqual([{ id, coHang: true }])
  })

  it('a sender that throws never turns the 201 into an error', async () => {
    const { app, coKeyAlice } = await dungApp({}, { guiNen: () => { throw new Error('boom') } })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const pageId = await taoTrang(app, coKeyAlice)
    expect((await tao(app, coKeyAlice, { loai: 'viet_bai', pageId, prompt: 'Viết bài' })).status).toBe(201)
  })

  it('phu_de and long_tieng are never pushed', async () => {
    const goi: string[] = []
    const { app, coKeyAlice } = await dungApp({}, { guiNen: (id) => { goi.push(id) } })
    const pageId = await taoTrang(app, coKeyAlice)
    const phuDe = await tao(app, coKeyAlice, {
      loai: 'phu_de', pageId, duLieu: { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' },
    })
    expect(phuDe.status).toBe(201)
    const longTieng = await tao(app, coKeyAlice, { loai: 'long_tieng', pageId, prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
    expect(longTieng.status).toBe(201)
    expect(goi).toEqual([])
  })

  it('without a sender (env unset) creating a viet_bai task works as before', async () => {
    const { app, coKeyAlice } = await dungApp()
    const pageId = await taoTrang(app, coKeyAlice)
    expect((await tao(app, coKeyAlice, { loai: 'viet_bai', pageId, prompt: 'Viết bài' })).status).toBe(201)
  })
})
