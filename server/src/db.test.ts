import { readFileSync } from 'node:fs'
import pg from 'pg'
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { createDb, GIA_HAN_DUYET_MS, LOI_QUET_TREO, mapAgentTask, rollbackVaNha, SO_NGUOI_TRONG_TIN, type CursorPhanHoi, type Db, type FileRefMoi } from './db.js'
import { SQL_KHOA_TASK_NGAY, khoaTaskNgay } from './db/tasks.js'
import { TTL_DANG_CHAY_THEO_LOAI } from './duLieuTask.js'

describe('layTasksTheoTrang không kéo cột prompt — khoá không cần Postgres', () => {
  const NGUON_DB = readFileSync(new URL('./db/tasks.ts', import.meta.url), 'utf-8')
  it('SQL của layTasksTheoTrang không SELECT prompt', () => {
    const than = NGUON_DB.split('async layTasksTheoTrang(')[1]?.split('async layTask(')[0] ?? ''
    expect(than.length).toBeGreaterThan(100)
    expect(than.length).toBeLessThan(1500)
    const sql = than.match(/`([^`]*SELECT[^`]*)`/)?.[1] ?? ''
    expect(sql).toContain('SELECT')
    expect(sql).not.toMatch(/\bprompt\b/)
  })
  it('layTasksCho và layTask VẪN SELECT prompt (worker cần prompt)', () => {
    for (const ten of ['async layTasksCho(', 'async layTask(']) {
      const than = NGUON_DB.split(ten)[1]?.split('\n    },')[0] ?? ''
      expect(than, ten).toMatch(/SELECT[^`]*\bprompt\b/)
    }
  })
})

// Client giả, không cần Postgres thật: kiểm hành vi release khi
// ROLLBACK thành công lẫn khi chính ROLLBACK cũng ném (kết nối đã chết).
describe('rollbackVaNha — không cần Postgres', () => {
  const clientGia = () => {
    const goiRelease: unknown[] = []
    return {
      client: { query: vi.fn(), release: vi.fn((err?: unknown) => goiRelease.push(err)) } as unknown as pg.PoolClient,
      goiRelease,
    }
  }
  it('ROLLBACK thành công: nhả client KHÔNG kèm lỗi', async () => {
    const { client, goiRelease } = clientGia()
    ;(client.query as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(undefined)
    await rollbackVaNha(client)
    expect(client.query).toHaveBeenCalledWith('ROLLBACK')
    expect(goiRelease).toEqual([undefined])
  })
  it('ROLLBACK cũng ném (kết nối chết): nhả client KÈM lỗi ROLLBACK để pool loại bỏ, hàm không tự ném lại', async () => {
    const { client, goiRelease } = clientGia()
    const loiRollback = new Error('kết nối đã đóng')
    ;(client.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(loiRollback)
    await expect(rollbackVaNha(client)).resolves.toBeUndefined()
    expect(goiRelease).toEqual([loiRollback])
  })
  it('ROLLBACK ném giá trị không phải Error: vẫn bọc thành Error trước khi release (pg đòi tham số release là Error | undefined)', async () => {
    const { client, goiRelease } = clientGia()
    ;(client.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue('chuỗi lỗi lạ')
    await rollbackVaNha(client)
    expect(goiRelease).toHaveLength(1)
    expect(goiRelease[0]).toBeInstanceOf(Error)
    expect((goiRelease[0] as Error).message).toContain('chuỗi lỗi lạ')
  })
})

// Test cần Postgres thật — bỏ qua nếu môi trường không cấp DATABASE_URL_TEST
const url = process.env.DATABASE_URL_TEST
describe.skipIf(!url)('db (Postgres thật)', () => {
  let db: Db
  beforeAll(async () => {
    db = await createDb(url as string)
  })
  afterAll(async () => {
    await db.end()
  })
  beforeEach(async () => {
    // dọn sạch giữa các test — bảng do createDb tự tạo
    await (db as unknown as { _truncateForTest(): Promise<void> })._truncateForTest()
  })

  it('fetchDocument trả null khi chưa có, round-trip bytes sau store', async () => {
    expect(await db.fetchDocument('page:abc')).toBeNull()
    const data = new Uint8Array([1, 2, 3, 250])
    await db.storeDocument('page:abc', data)
    const round = await db.fetchDocument('page:abc')
    expect(round).not.toBeNull()
    expect(Array.from(round as Uint8Array)).toEqual([1, 2, 3, 250])
  })

  it('storeDocument lần 2 ghi đè (upsert) và updated_at đổi', async () => {
    await db.storeDocument('workspace', new Uint8Array([1]))
    await db.storeDocument('workspace', new Uint8Array([9, 9]))
    expect(Array.from((await db.fetchDocument('workspace')) as Uint8Array)).toEqual([9, 9])
  })

  // fetchDocumentsUpdatedAt (W4, gộp N lời gọi tuần tự của tìm toàn văn thành
  // một round-trip — xem docstring ở db.ts) — sibling Postgres thật của test
  // trên, kiểm cùng bảng `documents` nhưng qua đường `= ANY($1)`.
  it('fetchDocumentsUpdatedAt: gộp nhiều tên, bỏ qua tên chưa tồn tại, mảng rỗng → Map rỗng', async () => {
    await db.storeDocument('a', new Uint8Array([1]))
    await db.storeDocument('b', new Uint8Array([2]))
    const ra = await db.fetchDocumentsUpdatedAt(['a', 'b', 'khong-ton-tai'])
    expect([...ra.keys()].sort()).toEqual(['a', 'b'])
    expect(ra.get('a')).toEqual(await db.fetchDocumentUpdatedAt('a'))
    expect(ra.get('b')).toEqual(await db.fetchDocumentUpdatedAt('b'))
    expect(await db.fetchDocumentsUpdatedAt([])).toEqual(new Map())
  })

  it('api_keys: insert → hasApiKey đúng hash, list, delete', async () => {
    await db.insertApiKey('leo', 'k1', 'hash-a', 'máy A', new Date('2026-08-01T00:00:00Z'))
    expect(await db.hasApiKey('leo', 'hash-a')).toBe(true)
    expect(await db.hasApiKey('leo', 'hash-b')).toBe(false)
    expect(await db.listApiKeys('leo')).toEqual([
      { id: 'k1', label: 'máy A', createdAt: '2026-08-01T00:00:00.000Z' },
    ])
    expect(await db.deleteApiKey('leo', 'k1')).toBe(true)
    expect(await db.deleteApiKey('leo', 'k1')).toBe(false)
  })

  it('snapshots: insertIfMissing không trùng slot, prune giữ N slot mới nhất', async () => {
    const bytes = new Uint8Array([7])
    await db.insertSnapshotIfMissing('leo/workspace', 'hourly', '2026-08-01T10', bytes)
    await db.insertSnapshotIfMissing('leo/workspace', 'hourly', '2026-08-01T10', bytes) // idempotent
    await db.insertSnapshotIfMissing('leo/workspace', 'hourly', '2026-08-01T11', bytes)
    await db.insertSnapshotIfMissing('leo/workspace', 'hourly', '2026-08-01T12', bytes)
    expect((await db.listSnapshotSlots('leo')).filter((s) => s.kind === 'hourly')).toHaveLength(3)
    await db.pruneSnapshots('hourly', 2)
    const slots = (await db.listSnapshotSlots('leo')).filter((s) => s.kind === 'hourly').map((s) => s.name)
    expect(slots.sort()).toEqual(['2026-08-01T11', '2026-08-01T12'])
    const docs = await db.listSnapshotDocs('hourly', '2026-08-01T12', 'leo')
    expect(docs.map((d) => ({ docName: d.docName, bytes: d.bytes }))).toEqual([
      { docName: 'leo/workspace', bytes: 1 },
    ])
    expect(Array.from((await db.readSnapshotDoc('hourly', '2026-08-01T12', 'leo/workspace', 'leo')) ?? [])).toEqual([7])
  })

  it('snapshot của người khác: không liệt kê, không đọc được', async () => {
    await db.insertSnapshotIfMissing('mai/page:rieng', 'daily', '2026-08-01', new Uint8Array([9]))
    expect(await db.listSnapshotSlots('leo')).toEqual([])
    expect(await db.listSnapshotDocs('daily', '2026-08-01', 'leo')).toEqual([])
    expect(await db.readSnapshotDoc('daily', '2026-08-01', 'mai/page:rieng', 'leo')).toBeNull()
    // Chính chủ thì vẫn đọc được — chứng minh dữ liệu có thật, không phải bộ
    // lọc chặn nhầm mọi thứ.
    expect(await db.readSnapshotDoc('daily', '2026-08-01', 'mai/page:rieng', 'mai')).not.toBeNull()
  })

  it('listSnapshotsForDoc: đúng doc, đúng owner, mới nhất trước, kèm bytes + md5', async () => {
    await db.insertSnapshotIfMissing('leo/page:a', 'hourly', '2026-08-01T10', new Uint8Array([1, 2]))
    await db.insertSnapshotIfMissing('leo/page:a', 'daily', '2026-08-01', new Uint8Array([1, 2]))
    await db.insertSnapshotIfMissing('leo/page:a', 'hourly', '2026-08-01T11', new Uint8Array([3]))
    await db.insertSnapshotIfMissing('leo/page:b', 'hourly', '2026-08-01T11', new Uint8Array([9]))
    const moc = await db.listSnapshotsForDoc('leo/page:a', 'leo')
    expect(moc).toHaveLength(3)
    // Mới nhất trước — taken_at là now() lúc insert nên T11 (insert sau) đứng đầu.
    expect(moc[0]).toMatchObject({ kind: 'hourly', name: '2026-08-01T11', bytes: 1 })
    // Hai bản cùng bytes → cùng hash; bản khác → hash khác.
    const hashCua = (name: string) => moc.find((m) => m.name === name)?.hash
    expect(hashCua('2026-08-01T10')).toBe(hashCua('2026-08-01'))
    expect(hashCua('2026-08-01T11')).not.toBe(hashCua('2026-08-01T10'))
    expect(moc[0].hash).toMatch(/^[0-9a-f]{32}$/)
    expect(new Date(moc[0].takenAt).toString()).not.toBe('Invalid Date')
    // Owner khác → rỗng dù docName đúng (hàng rào thứ hai).
    expect(await db.listSnapshotsForDoc('leo/page:a', 'mai')).toEqual([])
    expect(await db.listSnapshotsForDoc('leo/page:khong-co', 'leo')).toEqual([])
  })

  it('listDocuments trả kèm updated_at — mốc thời gian mà GC dùng để tính grace period', async () => {
    await db.storeDocument('page:a', new Uint8Array([1]))
    const rows = await db.listDocuments()
    expect(rows.map((r) => r.name)).toEqual(['page:a'])
    expect(rows[0].updatedAt).toBeInstanceOf(Date)
    // now() của Postgres, không phải giờ máy chạy test — chỉ cần nó hợp lý.
    expect(Math.abs(Date.now() - rows[0].updatedAt.getTime())).toBeLessThan(60_000)
  })

  it('deleteDocumentWithSnapshots xoá cả document lẫn MỌI snapshot của nó, không đụng doc khác', async () => {
    await db.storeDocument('leo/page:xoa', new Uint8Array([1]))
    await db.storeDocument('leo/page:giu', new Uint8Array([2]))
    await db.insertSnapshotIfMissing('leo/page:xoa', 'hourly', '2026-08-01T10', new Uint8Array([1]))
    await db.insertSnapshotIfMissing('leo/page:xoa', 'daily', '2026-08-01', new Uint8Array([1]))
    await db.insertSnapshotIfMissing('leo/page:giu', 'daily', '2026-08-01', new Uint8Array([2]))

    await db.deleteDocumentWithSnapshots('leo/page:xoa')

    expect(await db.fetchDocument('leo/page:xoa')).toBeNull()
    expect(await db.fetchDocument('leo/page:giu')).not.toBeNull()
    expect(await db.listSnapshotDocs('hourly', '2026-08-01T10', 'leo')).toEqual([])
    expect((await db.listSnapshotDocs('daily', '2026-08-01', 'leo')).map((d) => d.docName)).toEqual([
      'leo/page:giu',
    ])
  })

  it('deleteDocumentWithSnapshots trên tên không tồn tại: không ném, không đụng gì', async () => {
    await db.storeDocument('leo/page:giu', new Uint8Array([2]))
    await db.deleteDocumentWithSnapshots('leo/page:khong-co')
    expect(await db.fetchDocument('leo/page:giu')).not.toBeNull()
  })

  it('public_links: insert → đọc theo slug và theo doc, list theo owner', async () => {
    expect(await db.insertPublicLink('ghi-chu', 'leo/page:p1', 'leo', 'Ghi chú', '📝')).toBe(true)
    expect(await db.readPublicLinkBySlug('ghi-chu')).toMatchObject({
      slug: 'ghi-chu',
      docName: 'leo/page:p1',
      title: 'Ghi chú',
      icon: '📝',
    })
    expect(await db.readPublicLinkByDoc('leo/page:p1')).toMatchObject({ slug: 'ghi-chu' })
    expect(await db.readPublicLinkBySlug('khong-co')).toBeNull()
    expect((await db.listPublicLinks('leo')).map((r) => r.slug)).toEqual(['ghi-chu'])
    expect(await db.listPublicLinks('nguoi-khac')).toEqual([])
  })

  it('insertPublicLink trả false khi đụng slug HOẶC đụng doc_name', async () => {
    expect(await db.insertPublicLink('a', 'leo/page:p1', 'leo', 'A', null)).toBe(true)
    // đụng slug (doc khác)
    expect(await db.insertPublicLink('a', 'leo/page:p2', 'leo', 'A2', null)).toBe(false)
    // đụng doc_name (slug khác) — một trang tối đa một link
    expect(await db.insertPublicLink('b', 'leo/page:p1', 'leo', 'B', null)).toBe(false)
  })

  it('update/delete lọc theo owner — người khác không đụng được', async () => {
    await db.insertPublicLink('a', 'leo/page:p1', 'leo', 'A', null)
    expect(await db.updatePublicLinkCauHinh('a', 'ke-la', { meta: { title: 'Bị đổi', icon: null } })).toBe(false)
    expect(await db.deletePublicLink('a', 'ke-la')).toBe(false)
    expect(await db.readPublicLinkBySlug('a')).toMatchObject({ title: 'A' })
    expect(await db.updatePublicLinkCauHinh('a', 'leo', { meta: { title: 'Đã đổi', icon: '🎯' } })).toBe(true)
    expect(await db.readPublicLinkBySlug('a')).toMatchObject({ title: 'Đã đổi', icon: '🎯' })
    expect(await db.deletePublicLink('a', 'leo')).toBe(true)
    expect(await db.readPublicLinkBySlug('a')).toBeNull()
  })

  // PATCH title/icon + cấu hình đi MỘT câu UPDATE (`meta` là một trường của
  // cùng patch) — hai câu thì meta ghi xong rồi cấu hình lỗi là link nửa vời.
  it('updatePublicLinkCauHinh nhận meta cùng lượt với cấu hình; meta ghi đè cả title lẫn icon', async () => {
    await db.insertPublicLink('a', 'leo/page:p1', 'leo', 'A', '📗', 'form')
    expect(await db.updatePublicLinkCauHinh('a', 'leo', { meta: { title: 'B', icon: null }, dongNhan: true, phamVi: 'dich_danh' })).toBe(true)
    expect(await db.readPublicLinkBySlug('a')).toMatchObject({ title: 'B', icon: null, dongNhan: true, phamVi: 'dich_danh', cheDo: 'form' })
  })

  // Lưới an toàn: xoá document (orphan GC) phải thu hồi luôn link công khai,
  // nếu không thì trang đã xoá vẫn đọc được qua link cũ.
  it('deleteDocumentWithSnapshots xoá kèm public_links của doc đó', async () => {
    await db.storeDocument('leo/page:p1', new Uint8Array([1]))
    await db.insertPublicLink('a', 'leo/page:p1', 'leo', 'A', null)
    await db.deleteDocumentWithSnapshots('leo/page:p1')
    expect(await db.readPublicLinkBySlug('a')).toBeNull()
  })

  it('ping trả true trên pool đang sống', async () => {
    expect(await db.ping()).toBe(true)
  })

  it('ping trả FALSE khi pool không dùng được — nhánh thất bại phải thật sự chạy', async () => {
    // Nếu chỉ có test "trả true" phía trên thì đổi `catch { return false }`
    // thành `return true` vẫn xanh toàn bộ, và /api/health sẽ báo khoẻ vĩnh
    // viễn — làm mù đúng cái gate mà cả PR này dựng lên. Đây là mắt xích đầu
    // tiên của chuỗi, nên nó phải được khoá ở CẢ HAI chiều.
    //
    // Dùng một Db RIÊNG rồi đóng nó, thay vì đóng `db` dùng chung (afterAll
    // gọi end() lần nữa là pg ném) hoặc trỏ vào cổng chết (createDb chạy
    // SCHEMA_SQL nên sẽ ném ngay trong createDb, chưa tới được ping).
    const dbRieng = await createDb(url as string)
    await dbRieng.end()
    expect(await dbRieng.ping()).toBe(false)
  })

  // Mọi khẳng định "CAS atomic" của hàng đợi task (agentTasks*.test.ts) đều
  // chạy trên fake TaskDb ĐỒNG BỘ trong JS — nơi hai lượt gọi không bao giờ
  // thật sự chồng nhau, nên fake đó không chứng minh được gì về câu SQL. Chỉ
  // Postgres thật mới đo được `UPDATE ... WHERE trang_thai = $3` có đúng là
  // single-writer hay không.
  describe('agent_tasks — CAS trên SQL thật', () => {
    const moiTask = (id: string) => ({ id, username: 'leo', loai: 'viet_bai', pageId: 'p1', prompt: 'viết đi' })

    it('nhanTask: hai lượt CHỒNG NHAU chỉ đúng một lượt thắng', async () => {
      await db.taoTask(moiTask('t1'))
      // Promise.all chứ không tuần tự: hai câu UPDATE cùng bay tới Postgres,
      // đúng hình dạng "worker chạy hai tiến trình cùng poll".
      const ketQua = await Promise.all([db.nhanTask('leo', 't1'), db.nhanTask('leo', 't1')])
      expect(ketQua.filter(Boolean).length).toBe(1)
      expect((await db.layTask('leo', 't1'))?.trangThai).toBe('dang_chay')
    })

    it('doiTrangThaiTask: hai lượt dang_chay→xong chồng nhau chỉ một lượt thắng', async () => {
      await db.taoTask(moiTask('t2'))
      await db.nhanTask('leo', 't2')
      const ketQua = await Promise.all([
        db.doiTrangThaiTask('leo', 't2', { tu: 'dang_chay', den: 'xong' }),
        db.doiTrangThaiTask('leo', 't2', { tu: 'dang_chay', den: 'xong' }),
      ])
      expect(ketQua.filter(Boolean).length).toBe(1)
    })

    it('doiTrangThaiTask loi→xong chỉ đi khi `loi` đúng chuỗi yêu cầu, và xoá `loi`', async () => {
      await db.taoTask(moiTask('t9'))
      await db.nhanTask('leo', 't9')
      await db.doiTrangThaiTask('leo', 't9', { tu: 'dang_chay', den: 'loi', loi: 'LLM timeout' })
      expect(await db.doiTrangThaiTask('leo', 't9', { tu: 'loi', den: 'xong', loiHienTai: 'Flywheel không phản hồi' })).toBe(false)
      expect((await db.layTask('leo', 't9'))?.trangThai).toBe('loi')

      await db.taoTask(moiTask('t10'))
      await db.nhanTask('leo', 't10')
      expect(await db.quetTaskTreo(0, 600)).toBe(1)
      expect(await db.doiTrangThaiTask('leo', 't10', { tu: 'loi', den: 'xong', loiHienTai: 'Worker không phản hồi' })).toBe(true)
      const t10 = await db.layTask('leo', 't10')
      expect(t10?.trangThai).toBe('xong')
      expect(t10?.loi).toBeNull()
    })

    it('doiTrangThaiTask trả false khi trạng thái nguồn không khớp', async () => {
      await db.taoTask(moiTask('t3'))
      // Đang 'cho', không phải 'dang_chay' → không được thắng.
      expect(await db.doiTrangThaiTask('leo', 't3', { tu: 'dang_chay', den: 'xong' })).toBe(false)
      expect((await db.layTask('leo', 't3'))?.trangThai).toBe('cho')
    })

    it('layTasksCho chỉ trả task của đúng user và đúng trạng thái cho', async () => {
      await db.taoTask(moiTask('t4'))
      await db.taoTask({ ...moiTask('t5'), username: 'bob' })
      await db.taoTask(moiTask('t6'))
      await db.nhanTask('leo', 't6')
      expect((await db.layTasksCho('leo')).map((t) => t.id)).toEqual(['t4'])
      expect(await db.layTask('leo', 't5')).toBeNull()
    })

    it('layTasksTheoTrang: đúng user, đúng trang, mới nhất trước, tối đa 20', async () => {
      await db.taoTask(moiTask('a1'))
      await db.taoTask({ ...moiTask('a2'), pageId: 'p2' })
      await db.taoTask({ ...moiTask('a3'), username: 'bob' })
      await db.taoTask(moiTask('a4'))
      const ds = await db.layTasksTheoTrang('leo', 'p1')
      expect(ds.map((t) => t.id)).toEqual(['a4', 'a1'])
      expect(ds[0].trangThai).toBe('cho')
      // Shape trả về KHÔNG có prompt — kiểm bằng key, không bằng kiểu.
      expect(Object.keys(ds[0]).sort()).toEqual(['createdAt', 'id', 'loai', 'loi', 'pageId', 'trangThai'])
      for (let i = 0; i < 25; i += 1) await db.taoTask(moiTask(`b${i}`))
      expect((await db.layTasksTheoTrang('leo', 'p1')).length).toBe(20)
    })

    it('quetTaskTreo dọn ĐÚNG nhóm quá hạn, không đụng task còn mới', async () => {
      await db.taoTask(moiTask('t7')) // 'cho' còn mới
      await db.taoTask(moiTask('t8'))
      await db.nhanTask('leo', 't8') // 'dang_chay' còn mới
      // Trần 0 phút quét sạch mọi thứ quá hạn; trần lớn thì không đụng ai —
      // hai chiều để ca này không xanh bất kể tham số.
      expect(await db.quetTaskTreo(600, 600)).toBe(0)
      expect((await db.layTask('leo', 't8'))?.trangThai).toBe('dang_chay')

      expect(await db.quetTaskTreo(0, 600)).toBe(1)
      expect((await db.layTask('leo', 't8'))?.trangThai).toBe('loi')
      expect((await db.layTask('leo', 't8'))?.loi).toBe('Worker không phản hồi')
      expect((await db.layTask('leo', 't7'))?.trangThai).toBe('cho')

      expect(await db.quetTaskTreo(0, 0)).toBe(1)
      expect((await db.layTask('leo', 't7'))?.loi).toBe('Chưa có worker nhận việc')
    })

    it('taoTask lưu duLieu jsonb và trả lại nguyên vẹn qua layTask/layTasksCho', async () => {
      await db.upsertNguoiDung({ id: 'u1', email: 'u1@example.com', role: 'admin' }, new Date())
      await db.taoTask({ id: 't1', username: 'u1', loai: 'phu_de', pageId: 'p1', prompt: '', duLieu: { url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' } })
      await db.taoTask({ id: 't2', username: 'u1', loai: 'viet_bai', pageId: 'p1', prompt: 'x' })
      const t1 = await db.layTask('u1', 't1')
      expect(t1?.duLieu).toEqual({ url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' })
      expect((await db.layTask('u1', 't2'))?.duLieu).toBeNull()
      const cho = await db.layTasksCho('u1')
      expect(cho.map((t) => t.duLieu)).toEqual([{ url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }, null])
    })

    it('quetTaskTreo dùng TTL dang_chay theo loai, loai khác giữ TTL mặc định', async () => {
      await db.taoTask({ id: 'a', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
      await db.taoTask({ id: 'b', username: 'u1', loai: 'phu_de', pageId: 'p', prompt: '', duLieu: { url: 'x', videoId: 'dQw4w9WgXcQ' } })
      expect(await db.nhanTask('u1', 'a')).toBe(true)
      expect(await db.nhanTask('u1', 'b')).toBe(true)
      // default TTL 0 min sweeps everything claimed; long_tieng gets 600 min → survives
      expect(await db.quetTaskTreo(0, 600, { long_tieng: 600 })).toBe(1)
      expect((await db.layTask('u1', 'a'))?.trangThai).toBe('dang_chay')
      expect((await db.layTask('u1', 'b'))?.trangThai).toBe('loi')
      expect((await db.layTask('u1', 'b'))?.loi).toBe('Worker không phản hồi')
    })

    it('demTaskWorker24h đếm long_tieng của user, bỏ phu_de, viet_bai, dungLaiTu, hàng quá 24 giờ và lỗi mà /xong không hồi sinh', async () => {
      await db.taoTask({ id: 'c1', username: 'u1', loai: 'phu_de', pageId: 'p', prompt: '' })
      await db.taoTask({ id: 'c2', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '' })
      await db.taoTask({ id: 'c3', username: 'u1', loai: 'viet_bai', pageId: 'p', prompt: 'x' })
      await db.taoTask({ id: 'c4', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '', dungLaiTu: 'p0' })
      await db.taoTask({ id: 'c5', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '' })
      await db.taoTask({ id: 'c6', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '' })
      await db.taoTask({ id: 'c7', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '' })
      const raw = new pg.Pool({ connectionString: url as string })
      try {
        await raw.query("UPDATE agent_tasks SET created_at = now() - interval '25 hours' WHERE id = 'c5'")
        await raw.query("UPDATE agent_tasks SET trang_thai = 'loi', loi = 'yt-dlp hỏng' WHERE id = 'c6'")
        await raw.query("UPDATE agent_tasks SET trang_thai = 'loi', loi = $1 WHERE id = 'c7'", [LOI_QUET_TREO])
      } finally {
        await raw.end()
      }
      expect(await db.demTaskWorker24h('u1')).toBe(2)
      expect(await db.demTaskWorker24h('u2')).toBe(0)
    })

    it('taoTaskTrongTranNgay chờ advisory lock của user, rồi chèn đúng một lượt khi còn cap-1', async () => {
      const moi = (id: string, username = 'u1') => ({ id, username, loai: 'long_tieng' as const, pageId: 'p', prompt: '' })
      await db.taoTask(moi('t1'))
      await db.taoTask(moi('t2'))
      const giu = new pg.Pool({ connectionString: url as string })
      const holder = await giu.connect()
      try {
        await holder.query('BEGIN')
        await holder.query(SQL_KHOA_TASK_NGAY, [khoaTaskNgay('u1')])
        let xong = false
        const cho = Promise.all([db.taoTaskTrongTranNgay(moi('t3'), 3), db.taoTaskTrongTranNgay(moi('t4'), 3)])
        void cho.then(() => { xong = true })
        await new Promise((r) => setTimeout(r, 300))
        expect(xong).toBe(false)
        expect(await db.layTask('u1', 't3')).toBeNull()
        expect(await db.layTask('u1', 't4')).toBeNull()
        // Another user's lock key is distinct, so it does not wait.
        expect(await db.taoTaskTrongTranNgay(moi('t5', 'u2'), 3)).toBe(true)
        await holder.query('COMMIT')
        const kq = await cho
        expect(kq.filter(Boolean)).toHaveLength(1)
        expect(await db.demTaskWorker24h('u1')).toBe(3)
        expect(await db.taoTaskTrongTranNgay(moi('t6'), 3)).toBe(false)
      } finally {
        holder.release()
        await giu.end()
      }
    })

    it('layChuTask trả chủ + trạng thái, null khi id lạ', async () => {
      await db.taoTask({ id: 'o1', username: 'u1', loai: 'phu_de', pageId: 'p', prompt: '' })
      expect(await db.layChuTask('o1')).toEqual({ username: 'u1', trangThai: 'cho' })
      expect(await db.layChuTask('khong-co')).toBeNull()
    })

    it('layTasksChoMoiChu gộp task cho của mọi user, cũ nhất trước, bỏ dang_chay', async () => {
      await db.taoTask({ id: 'm1', username: 'u1', loai: 'phu_de', pageId: 'p', prompt: '' })
      await db.taoTask({ id: 'm2', username: 'u2', loai: 'long_tieng', pageId: 'p', prompt: '' })
      await db.taoTask({ id: 'm3', username: 'u1', loai: 'phu_de', pageId: 'p', prompt: '' })
      await db.nhanTask('u1', 'm3')
      const raw = new pg.Pool({ connectionString: url as string })
      try {
        await raw.query("UPDATE agent_tasks SET created_at = now() - interval '1 hour' WHERE id = 'm2'")
      } finally {
        await raw.end()
      }
      expect((await db.layTasksChoMoiChu()).map((t) => t.id)).toEqual(['m2', 'm1'])
    })

    // Đo đúng MỐC THẬT mà index.ts dùng production (`TTL_DANG_CHAY_THEO_LOAI.long_tieng`
    // = 90). Ép `claimed_at` bằng `_queryForTest` để đo đúng hai phía của mốc
    // 90 phút mà không phải chờ 90 phút thật trong test.
    it('quetTaskTreo: TTL long_tieng đúng MỐC THẬT 90 phút — còn 5 giây trong hạn thì sống, quá 5 giây thì bị dọn', async () => {
      const ttl = TTL_DANG_CHAY_THEO_LOAI.long_tieng
      expect(ttl).toBeDefined()
      await db.taoTask({ id: 'ttl-a', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
      await db.taoTask({ id: 'ttl-b', username: 'u1', loai: 'long_tieng', pageId: 'p', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
      expect(await db.nhanTask('u1', 'ttl-a')).toBe(true)
      expect(await db.nhanTask('u1', 'ttl-b')).toBe(true)
      const luiClaimedAt = (id: string, dau: '+' | '-') =>
        (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })._queryForTest(
          `UPDATE agent_tasks SET claimed_at = now() - make_interval(mins => $2::int) ${dau} interval '5 seconds' WHERE id = $1`,
          [id, ttl],
        )
      await luiClaimedAt('ttl-a', '+') // ttl phút TRỪ 5 giây trước — còn hạn
      await luiClaimedAt('ttl-b', '-') // ttl phút CỘNG 5 giây trước — quá hạn
      expect(await db.quetTaskTreo(30, 600, TTL_DANG_CHAY_THEO_LOAI)).toBe(1)
      expect((await db.layTask('u1', 'ttl-a'))?.trangThai).toBe('dang_chay')
      expect((await db.layTask('u1', 'ttl-b'))?.trangThai).toBe('loi')
      expect((await db.layTask('u1', 'ttl-b'))?.loi).toBe('Worker không phản hồi')
    })

    describe('ket_qua_tam (partial dub manifest)', () => {
      const manifest = { phienBan: 2, taoLuc: 1, files: [{ id: 'f1' }], segments: [{ i: 0 }] }
      const taoLongTieng = async (id: string) => {
        await db.taoTask({ id, username: 'leo', loai: 'long_tieng', pageId: 'p', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
        await db.nhanTask('leo', id)
      }

      it('ket_qua_tam: ghiKetQuaTam on a dang_chay long_tieng task stores the manifest', async () => {
        await taoLongTieng('kq1')
        expect(await db.layTask('leo', 'kq1')).toMatchObject({ ketQuaTam: null })
        expect(await db.ghiKetQuaTam('leo', 'kq1', manifest, null)).toBe(true)
        expect((await db.layTask('leo', 'kq1'))?.ketQuaTam).toEqual(manifest)
        const moi = { ...manifest, segments: [{ i: 0 }, { i: 1 }] }
        expect(await db.ghiKetQuaTam('leo', 'kq1', moi, manifest)).toBe(true)
        expect((await db.layTask('leo', 'kq1'))?.ketQuaTam).toEqual(moi)
      })

      it('ket_qua_tam: ghiKetQuaTam writes only over the value the caller read (CAS)', async () => {
        await taoLongTieng('kq7')
        const dai = { ...manifest, segments: [{ i: 0 }, { i: 1 }] }
        expect(await db.ghiKetQuaTam('leo', 'kq7', dai, null)).toBe(true)
        // Read null before `dai` landed: the stale write must lose.
        expect(await db.ghiKetQuaTam('leo', 'kq7', manifest, null)).toBe(false)
        expect(await db.ghiKetQuaTam('leo', 'kq7', manifest, { ...dai, segments: [] })).toBe(false)
        expect((await db.layTask('leo', 'kq7'))?.ketQuaTam).toEqual(dai)
        // Key order differs from what was stored: jsonb equality, not text.
        const daiDaoKhoa = { segments: dai.segments, files: dai.files, taoLuc: dai.taoLuc, phienBan: dai.phienBan }
        const daiHon = { ...dai, segments: [{ i: 0 }, { i: 1 }, { i: 2 }] }
        expect(await db.ghiKetQuaTam('leo', 'kq7', daiHon, daiDaoKhoa)).toBe(true)
        expect((await db.layTask('leo', 'kq7'))?.ketQuaTam).toEqual(daiHon)
      })

      it('ket_qua_tam: ghiKetQuaTam refuses a cho task, another loai, another user', async () => {
        await db.taoTask({ id: 'kq2', username: 'leo', loai: 'long_tieng', pageId: 'p', prompt: '', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
        expect(await db.ghiKetQuaTam('leo', 'kq2', manifest, null)).toBe(false)
        await db.taoTask({ id: 'kq3', username: 'leo', loai: 'phu_de', pageId: 'p', prompt: '', duLieu: { url: 'x', videoId: 'dQw4w9WgXcQ' } })
        await db.nhanTask('leo', 'kq3')
        expect(await db.ghiKetQuaTam('leo', 'kq3', manifest, null)).toBe(false)
        await taoLongTieng('kq4')
        expect(await db.ghiKetQuaTam('bob', 'kq4', manifest, null)).toBe(false)
        expect((await db.layTask('leo', 'kq2'))?.ketQuaTam).toBeNull()
        expect((await db.layTask('leo', 'kq3'))?.ketQuaTam).toBeNull()
        expect((await db.layTask('leo', 'kq4'))?.ketQuaTam).toBeNull()
      })

      it.each(['xong', 'loi'] as const)('ket_qua_tam: cleared on dang_chay -> %s', async (den) => {
        await taoLongTieng('kq5')
        await db.ghiKetQuaTam('leo', 'kq5', manifest, null)
        const chuyen = den === 'xong'
          ? { tu: 'dang_chay', den: 'xong' } as const
          : { tu: 'dang_chay', den: 'loi', loi: 'store_failed' } as const
        expect(await db.doiTrangThaiTask('leo', 'kq5', chuyen)).toBe(true)
        expect((await db.layTask('leo', 'kq5'))?.ketQuaTam).toBeNull()
      })

      it('ket_qua_tam: cleared when quetTaskTreo sweeps the task', async () => {
        await taoLongTieng('kq6')
        await db.ghiKetQuaTam('leo', 'kq6', manifest, null)
        expect(await db.quetTaskTreo(0, 600)).toBe(1)
        const t = await db.layTask('leo', 'kq6')
        expect(t?.trangThai).toBe('loi')
        expect(t?.ketQuaTam).toBeNull()
      })
    })

    describe('Task webhook columns (Phase 8C)', () => {
      it('only viet_bai tasks still cho and not delivered are listed, oldest first', async () => {
        await db.taoTask(moiTask('w1'))
        await db.taoTask({ ...moiTask('w2'), loai: 'phu_de', duLieu: { url: 'x', videoId: 'dQw4w9WgXcQ' } })
        await db.taoTask(moiTask('w3'))
        await db.nhanTask('leo', 'w3')
        await db.taoTask(moiTask('w4'))
        await db.ghiKetQuaWebhook('w4', { daGui: true, loi: null })
        await db.taoTask(moiTask('w5'))
        const ds = await db.layTasksChoGuiWebhook(50)
        expect(ds.map((t) => t.id)).toEqual(['w1', 'w5'])
        expect(ds[0]).toMatchObject({ username: 'leo', loai: 'viet_bai', pageId: 'p1', prompt: 'viết đi', lanThu: 0, kyLuc: null })
        expect(typeof ds[0].createdAt).toBe('string')
        expect((await db.layTaskChoGuiWebhook('w1'))?.id).toBe('w1')
        expect(await db.layTaskChoGuiWebhook('w2')).toBeNull()
        expect(await db.layTaskChoGuiWebhook('w4')).toBeNull()
      })

      it('nhanLuotWebhook: CAS on the attempt counter, only one of two concurrent claims wins', async () => {
        await db.taoTask(moiTask('w6'))
        const ketQua = await Promise.all([db.nhanLuotWebhook('w6', 0, 1700000000), db.nhanLuotWebhook('w6', 0, 1700000001)])
        expect(ketQua.filter(Boolean).length).toBe(1)
        const t = await db.layTaskChoGuiWebhook('w6')
        expect(t?.lanThu).toBe(1)
        expect([1700000000, 1700000001]).toContain(t?.kyLuc)
        await db.nhanTask('leo', 'w6')
        expect(await db.nhanLuotWebhook('w6', 1, 1700000002)).toBe(false)
      })

      it('ghiKetQuaWebhook records the error and the delivery time; cho→loi is a CAS', async () => {
        await db.taoTask(moiTask('w7'))
        await db.ghiKetQuaWebhook('w7', { daGui: false, loi: 'HTTP 503' })
        expect((await db.layTaskChoGuiWebhook('w7'))?.id).toBe('w7')
        expect(await db.doiTrangThaiTask('leo', 'w7', { tu: 'cho', den: 'loi', loi: 'Workflow từ chối việc (HTTP 422)' })).toBe(true)
        expect(await db.layTask('leo', 'w7')).toMatchObject({ trangThai: 'loi', loi: 'Workflow từ chối việc (HTTP 422)' })
        expect(await db.doiTrangThaiTask('leo', 'w7', { tu: 'cho', den: 'loi', loi: 'x' })).toBe(false)
      })
    })
  })

  describe('ai_su_dung — sổ trần token trên SQL thật', () => {
    it('congTokenNgay CỘNG DỒN chứ không ghi đè', async () => {
      expect(await db.tongTokenNgay('2026-08-26')).toBe(0)
      await db.congTokenNgay('2026-08-26', 100, 50)
      await db.congTokenNgay('2026-08-26', 7, 3)
      // 160, không phải 10 — `ON CONFLICT DO UPDATE` phải cộng vào giá trị cũ.
      expect(await db.tongTokenNgay('2026-08-26')).toBe(160)
    })

    it('mỗi ngày một sổ riêng, không lẫn sang ngày khác', async () => {
      await db.congTokenNgay('2026-08-26', 100, 0)
      await db.congTokenNgay('2026-08-27', 5, 0)
      expect(await db.tongTokenNgay('2026-08-26')).toBe(100)
      expect(await db.tongTokenNgay('2026-08-27')).toBe(5)
    })
  })

  describe('nguoi_dung + sso_jti + đếm trần', () => {
    const now = new Date('2026-09-04T00:00:00Z')

    it('upsertNguoiDung tạo rồi cập nhật role/email/dang_nhap_cuoi, giữ tao_luc', async () => {
      await db.upsertNguoiDung({ id: 'U1', email: 'a@x.vn', role: 'user' }, now)
      const sau = new Date('2026-09-05T00:00:00Z')
      await db.upsertNguoiDung({ id: 'U1', email: 'b@x.vn', role: 'admin' }, sau)
      const r = await db.docNguoiDung('U1')
      expect(r).not.toBeNull()
      expect(r?.email).toBe('b@x.vn')
      expect(r?.role).toBe('admin')
      expect(r?.taoLuc.toISOString()).toBe(now.toISOString())
      expect(r?.dangNhapCuoi.toISOString()).toBe(sau.toISOString())
    })

    it('docNguoiDung id lạ → null', async () => {
      expect(await db.docNguoiDung('khong-co')).toBeNull()
    })

    it('ghiJti lần đầu true, lần hai false; donJtiHetHan xoá đúng dòng đã quá hạn', async () => {
      const hetHan = new Date('2026-09-04T00:05:00Z')
      expect(await db.ghiJti('j1', hetHan)).toBe(true)
      expect(await db.ghiJti('j1', hetHan)).toBe(false)
      await db.ghiJti('j2', new Date('2026-09-04T01:00:00Z'))
      expect(await db.donJtiHetHan(new Date('2026-09-04T00:10:00Z'))).toBe(1)
      // j1 đã bị dọn nên ghi lại được; j2 vẫn còn
      expect(await db.ghiJti('j1', hetHan)).toBe(true)
      expect(await db.ghiJti('j2', hetHan)).toBe(false)
    })

    // Trần trang đếm từ workspace doc (`demTrangSong`, tran.ts), không còn
    // đếm dòng `documents` — không có truy vấn SQL riêng để test ở đây nữa.
    it('demLinkCongKhai theo owner', async () => {
      const b = new Uint8Array([1])
      await db.storeDocument('U1/page:a', b)
      await db.storeDocument('U2/page:c', b)
      await db.insertPublicLink('s1', 'U1/page:a', 'U1', 'A', null)
      await db.insertPublicLink('s2', 'U2/page:c', 'U2', 'C', null)
      expect(await db.demLinkCongKhai('U1')).toBe(1)
    })
  })

  describe('thiet_bi_cho (device login mailbox)', () => {
    const t0 = new Date('2026-09-19T10:00:00Z')
    const hetHan = new Date('2026-09-19T10:10:00Z')
    const row = { deviceHash: 'h1', userCode: 'ABCD-EFGH', hostname: 'pc1', taoLuc: t0, hetHan }

    it('start → docThietBiCho sees a pending row; poll says "cho"', async () => {
      await db.taoThietBiCho(row)
      expect(await db.docThietBiCho('ABCD-EFGH', t0)).toEqual({ deviceHash: 'h1', hostname: 'pc1', daDuyet: false })
      expect(await db.layKeyThietBiCho('h1', t0)).toEqual({ trangThai: 'cho' })
    })
    it('approve attaches key once; poll returns it exactly once, then the tombstone says "da-giao" with the label', async () => {
      await db.taoThietBiCho(row)
      expect(await db.duyetThietBiCho('ABCD-EFGH', 'nk:leo:abc', 'k1', 'leo', 'MCP pc1 2026-09-19', t0)).toBe(true)
      expect(await db.duyetThietBiCho('ABCD-EFGH', 'nk:leo:xyz', 'k2', 'leo', 'MCP pc1 2026-09-19', t0)).toBe(false)
      expect(await db.docThietBiCho('ABCD-EFGH', t0)).toMatchObject({ daDuyet: true })
      expect(await db.layKeyThietBiCho('h1', t0)).toEqual({ trangThai: 'san_sang', key: 'nk:leo:abc', label: 'MCP pc1 2026-09-19', id: 'k1' })
      // Second poll: the row is still there (not deleted) but the key is gone —
      // the caller can tell the user WHICH key to revoke.
      expect(await db.layKeyThietBiCho('h1', t0)).toEqual({ trangThai: 'da-giao', label: 'MCP pc1 2026-09-19' })
      expect(await db.docThietBiCho('ABCD-EFGH', t0)).toMatchObject({ daDuyet: true })
      expect(await db.duyetThietBiCho('ABCD-EFGH', 'nk:leo:xyz', 'k2', 'leo', 'l', t0)).toBe(false)
      const raw = new pg.Pool({ connectionString: url as string })
      try {
        const r = await raw.query<{ key: string | null; label: string | null; da_giao: boolean; key_id: string | null; key_owner: string | null }>(
          'SELECT key, label, da_giao, key_id, key_owner FROM thiet_bi_cho WHERE device_hash = $1',
          ['h1'],
        )
        // key_id/key_owner stay set on the tombstone — kept for
        // audit, harmless since `da_giao` already excludes this row from reclaim.
        expect(r.rows).toEqual([{ key: null, label: 'MCP pc1 2026-09-19', da_giao: true, key_id: 'k1', key_owner: 'leo' }])
      } finally {
        await raw.end()
      }
    })
    it('approve inside the last seconds of the TTL extends het_han by GIA_HAN_DUYET_MS so the poll still finds the key', async () => {
      await db.taoThietBiCho(row)
      const truocHetHan = new Date(hetHan.getTime() - 1000)
      expect(await db.duyetThietBiCho('ABCD-EFGH', 'nk:leo:abc', 'k1', 'leo', 'l', truocHetHan)).toBe(true)
      const sauHetHan = new Date(hetHan.getTime() + 30_000)
      expect(await db.layKeyThietBiCho('h1', sauHetHan)).toEqual({ trangThai: 'san_sang', key: 'nk:leo:abc', label: 'l', id: 'k1' })
      // ... but not beyond the grace: the sweep still reclaims the row.
      const sauGiaHan = new Date(truocHetHan.getTime() + GIA_HAN_DUYET_MS + 1)
      expect(await db.layKeyThietBiCho('h1', sauGiaHan)).toEqual({ trangThai: 'khong-thay' })
      expect(await db.donThietBiChoHetHan(sauGiaHan)).toBe(1)
    })
    it('expired rows are invisible to every read and swept by donThietBiChoHetHan', async () => {
      await db.taoThietBiCho(row)
      const sau = new Date('2026-09-19T10:11:00Z')
      expect(await db.docThietBiCho('ABCD-EFGH', sau)).toBeNull()
      expect(await db.duyetThietBiCho('ABCD-EFGH', 'nk:leo:abc', 'k1', 'leo', 'l', sau)).toBe(false)
      expect(await db.layKeyThietBiCho('h1', sau)).toEqual({ trangThai: 'khong-thay' })
      expect(await db.donThietBiChoHetHan(sau)).toBe(1)
      expect(await db.donThietBiChoHetHan(sau)).toBe(0)
    })
    it('user_code is unique among rows', async () => {
      await db.taoThietBiCho(row)
      await expect(db.taoThietBiCho({ ...row, deviceHash: 'h2' })).rejects.toThrow()
    })

    // Approved but never polled: the key exists in api_keys with
    // nobody able to reach it once the mailbox row expires. The sweep must
    // delete that orphaned api_keys row too.
    describe('donThietBiChoHetHan reclaims orphaned api_keys rows', () => {
      it('approved, never polled, then expired → matching api_keys row deleted, reclaim count logged', async () => {
        await db.insertApiKey('leo', 'k1', 'hash-abc', 'MCP pc1 2026-09-19', t0)
        await db.taoThietBiCho(row)
        expect(await db.duyetThietBiCho('ABCD-EFGH', 'nk:leo:abc', 'k1', 'leo', 'MCP pc1 2026-09-19', t0)).toBe(true)
        expect(await db.hasApiKey('leo', 'hash-abc')).toBe(true)
        const log = vi.spyOn(console, 'log').mockImplementation(() => {})
        try {
          const sauGiaHan = new Date(hetHan.getTime() + GIA_HAN_DUYET_MS + 1)
          expect(await db.donThietBiChoHetHan(sauGiaHan)).toBe(1)
          expect(log).toHaveBeenCalledTimes(1)
          expect(log.mock.calls[0][0]).toContain('1')
        } finally {
          log.mockRestore()
        }
        expect(await db.hasApiKey('leo', 'hash-abc')).toBe(false)
      })
      it('approved AND polled (da_giao) then expired → api_keys row untouched, no reclaim log', async () => {
        await db.insertApiKey('leo', 'k1', 'hash-abc', 'MCP pc1 2026-09-19', t0)
        await db.taoThietBiCho(row)
        expect(await db.duyetThietBiCho('ABCD-EFGH', 'nk:leo:abc', 'k1', 'leo', 'MCP pc1 2026-09-19', t0)).toBe(true)
        expect(await db.layKeyThietBiCho('h1', t0)).toMatchObject({ trangThai: 'san_sang' })
        const log = vi.spyOn(console, 'log').mockImplementation(() => {})
        try {
          const sauGiaHan = new Date(hetHan.getTime() + GIA_HAN_DUYET_MS + 1)
          expect(await db.donThietBiChoHetHan(sauGiaHan)).toBe(1)
          expect(log).not.toHaveBeenCalled()
        } finally {
          log.mockRestore()
        }
        expect(await db.hasApiKey('leo', 'hash-abc')).toBe(true)
      })
      it('never approved (key_id NULL) then expired → sweep does not touch api_keys at all', async () => {
        await db.insertApiKey('leo', 'k1', 'hash-abc', 'nào đó', t0)
        await db.taoThietBiCho(row)
        const sau = new Date('2026-09-19T10:11:00Z')
        expect(await db.donThietBiChoHetHan(sau)).toBe(1)
        expect(await db.hasApiKey('leo', 'hash-abc')).toBe(true)
      })
    })
  })

  describe('form_phan_hoi + che_do (F1)', () => {
    const cauHoi = [
      { blockId: 'q1', key: 'k', prompt: 'Câu 1?', kind: 'single' as const, options: [{ id: 'o1', label: 'A' }], unit: '', scaleMax: 5, batBuoc: false },
    ]
    it('link mới mặc định che_do=trang, pham_vi=cong_khai; insert với cheDo=form / phamVi=dich_danh đọc lại đúng', async () => {
      await db.insertPublicLink('a', 'u/page:p1', 'u', 'A', null)
      await db.insertPublicLink('b', 'u/page:p2', 'u', 'B', null, 'form')
      await db.insertPublicLink('c', 'u/page:p3', 'u', 'C', null, 'trang', 'dich_danh')
      const a = await db.readPublicLinkBySlug('a')
      expect(a?.cheDo).toBe('trang')
      expect(a?.phamVi).toBe('cong_khai')
      const b = await db.readPublicLinkBySlug('b')
      expect(b?.cheDo).toBe('form')
      expect(b?.yeuCauDanhTinh).toBe(false)
      expect(b?.dongNhan).toBe(false)
      expect(b?.phamVi).toBe('cong_khai')
      // Tạo thẳng dich_danh, không đi qua PATCH.
      expect((await db.readPublicLinkBySlug('c'))?.phamVi).toBe('dich_danh')
      expect(await db.listDocNameLinkRieng('u')).toEqual(['u/page:p3'])
    })
    it('updatePublicLinkCauHinh chỉ đổi trường có mặt; sai owner → false', async () => {
      await db.insertPublicLink('a', 'u/page:p1', 'u', 'A', null, 'form')
      expect(await db.updatePublicLinkCauHinh('a', 'u', { dongNhan: true })).toBe(true)
      const r = await db.readPublicLinkBySlug('a')
      expect(r?.dongNhan).toBe(true)
      expect(r?.cheDo).toBe('form')
      expect(await db.updatePublicLinkCauHinh('a', 'ke-la', { dongNhan: false })).toBe(false)
      expect((await db.readPublicLinkBySlug('a'))?.dongNhan).toBe(true)
      // patch rỗng: không ném, không đổi gì, vẫn true nếu hàng tồn tại…
      expect(await db.updatePublicLinkCauHinh('a', 'u', {})).toBe(true)
      // …và false khi slug lạ hoặc sai owner: route dựa vào đây để trả 404,
      // một `{}` mà trả true là PATCH rỗng lên link của người khác được 200.
      expect(await db.updatePublicLinkCauHinh('khong-co', 'u', {})).toBe(false)
      expect(await db.updatePublicLinkCauHinh('a', 'ke-la', {})).toBe(false)
    })
    it('phản hồi: insert → list (mới nhất trước) → read → delete; sai owner không thấy', async () => {
      await db.insertPhanHoi({ id: 'r1', docName: 'u/page:p1', owner: 'u', ten: 'An', email: 'an@x.vn', cauHoi, traLoi: { q1: ['o1'] } })
      await db.insertPhanHoi({ id: 'r2', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      const ds = await db.listPhanHoi('u', 'u/page:p1', { gioiHan: 500, sau: null })
      expect(ds.phanHoi.map((r) => r.id)).toEqual(['r2', 'r1'])
      expect(ds.phanHoi[1]).toMatchObject({ ten: 'An', email: 'an@x.vn' })
      expect(await db.demPhanHoi('u/page:p1')).toBe(2)
      const r1 = await db.readPhanHoi('u', 'u/page:p1', 'r1')
      expect(r1?.cauHoi).toEqual(cauHoi)
      expect(r1?.traLoi).toEqual({ q1: ['o1'] })
      expect(await db.readPhanHoi('ke-la', 'u/page:p1', 'r1')).toBeNull()
      expect((await db.listPhanHoi('ke-la', 'u/page:p1', { gioiHan: 500, sau: null })).phanHoi).toEqual([])
      expect(await db.deletePhanHoi('ke-la', 'u/page:p1', 'r1')).toBe(false)
      expect(await db.deletePhanHoi('u', 'u/page:p1', 'r1')).toBe(true)
      expect(await db.demPhanHoi('u/page:p1')).toBe(1)
    })
    // Trần MỀM (đếm rồi INSERT ở hai câu) để N lượt nộp song song lọt qua cửa
    // sổ rate-limit vượt trần vài đơn vị. Đếm + INSERT trong MỘT transaction
    // giữ advisory lock theo doc_name → không bao giờ vượt.
    it('insertPhanHoi với tranMoiForm: đúng N lượt song song được ghi, phần dư trả false; không tran → không chặn', async () => {
      const nop = (id: string, tranMoiForm?: number) =>
        db.insertPhanHoi({ id, docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {}, tranMoiForm })
      const kq = await Promise.all(Array.from({ length: 12 }, (_, i) => nop(`r${i}`, 3)))
      expect(kq.filter(Boolean)).toHaveLength(3)
      expect(await db.demPhanHoi('u/page:p1')).toBe(3)
      expect(await nop('them', 3)).toBe(false)
      // Form khác không bị khoá chung.
      expect(await db.insertPhanHoi({ id: 'k', docName: 'u/page:p2', owner: 'u', ten: null, email: null, cauHoi, traLoi: {}, tranMoiForm: 3 })).toBe(true)
      // Không truyền trần (seed, test) → ghi vô điều kiện.
      expect(await nop('khong-tran')).toBe(true)
      expect(await db.demPhanHoi('u/page:p1')).toBe(4)
    })
    // Form khác giữ CÙNG advisory lock (docName trùng) ngoài
    // transaction của insertPhanHoi: lượt nộp phải huỷ vì SET LOCAL lock_timeout,
    // trả false (route dịch 429 qua-tran) thay vì treo/ném, và không để lại hàng.
    it('insertPhanHoi với tranMoiForm: khoá bị giữ quá lock_timeout → trả false, không ném', async () => {
      const giuKhoa = new pg.Client({ connectionString: url })
      await giuKhoa.connect()
      await giuKhoa.query('BEGIN')
      await giuKhoa.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', ['u/page:khoa'])
      try {
        await expect(
          db.insertPhanHoi({ id: 'r1', docName: 'u/page:khoa', owner: 'u', ten: null, email: null, cauHoi, traLoi: {}, tranMoiForm: 3 }),
        ).resolves.toBe(false)
        expect(await db.demPhanHoi('u/page:khoa')).toBe(0)
      } finally {
        await giuKhoa.query('ROLLBACK')
        await giuKhoa.end()
      }
    })
    it('listPhanHoi tôn trọng limit', async () => {
      for (let i = 0; i < 3; i += 1) {
        await db.insertPhanHoi({ id: `r${i}`, docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      }
      expect((await db.listPhanHoi('u', 'u/page:p1', { gioiHan: 2, sau: null })).phanHoi).toHaveLength(2)
    })
    // Route đã kẹp 1..200, nhưng tầng db phải tự đứng vững — gioiHan 0
    // trả trang rỗng kèm `tiep: null` (nói dối "hết"), âm thì Postgres ném lỗi
    // LIMIT khó hiểu. Lỗi lập trình → RangeError ngay, không phải 503 câm.
    it('listPhanHoi/listPhanHoiChiTiet từ chối gioiHan ≤ 0 hoặc không nguyên bằng RangeError', async () => {
      for (const gioiHan of [0, -1, 1.5, Number.NaN]) {
        await expect(db.listPhanHoi('u', 'u/page:p1', { gioiHan, sau: null }), String(gioiHan)).rejects.toThrow(RangeError)
        await expect(db.listPhanHoiChiTiet('u', 'u/page:p1', { gioiHan, sau: null }), String(gioiHan)).rejects.toThrow(RangeError)
      }
    })
    // F3 — cursor phải mang nop_luc::text THÔ (micro giây): hai dòng cùng mili
    // giây mà so bằng ISO (toISOString làm tròn ms) là trùng hoặc sót dòng.
    it('listPhanHoi cursor: 3 trang không trùng/không sót kể cả hai dòng CÙNG nop_luc; trang cuối tiep=null', async () => {
      // 7 dòng cách nhau 1 s: r0 = 10:00:00 … r6 = 10:00:06.
      for (let i = 0; i < 7; i += 1) {
        await db.insertPhanHoi({ id: `r${i}`, docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
        await (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })._queryForTest(
          'UPDATE form_phan_hoi SET nop_luc = $1::timestamptz WHERE id = $2', [new Date(Date.parse('2026-09-13T10:00:00.000Z') + i * 1000).toISOString(), `r${i}`],
        )
      }
      // Ép r4 và r3 CÙNG mốc (micro giây thật, không qua Date của JS) — và cặp
      // tie này phải VẮT QUA ranh giới trang (gioiHan 3: trang 1 = r6,r5,r4;
      // trang 2 bắt đầu bằng r3): chỉ khi đó mutant "bỏ `, id` khỏi tuple"
      // (mất r3) và "`<=` thay `<`" (trùng r4) mới đỏ.
      await (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })._queryForTest(
        `UPDATE form_phan_hoi SET nop_luc = $1::timestamptz WHERE id IN ('r4', 'r3')`, ['2026-09-13T10:00:03.123456Z'],
      )
      const thay: string[] = []
      let sau: CursorPhanHoi | null = null
      for (let trang = 0; trang < 5; trang += 1) {
        const kq = await db.listPhanHoi('u', 'u/page:p1', { gioiHan: 3, sau })
        thay.push(...kq.phanHoi.map((p) => p.id))
        // `nop_luc_tho` phải là chuỗi UTC CỐ ĐỊNH của `to_char` (không phụ thuộc
        // DateStyle session) — regex khớp `NOP_LUC_THO_RE` ở formPhanHoi.ts.
        if (trang === 0) expect(kq.tiep?.nopLucTho).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/)
        if (kq.tiep === null) break
        sau = kq.tiep
      }
      // Mới nhất trước; r4/r3 cùng mốc thì id DESC. Mutant: bỏ `+ 1` ở LIMIT
      // → chỉ 3 dòng; `<=` → r4 lặp; bỏ id → mất r3.
      expect(thay).toEqual(['r6', 'r5', 'r4', 'r3', 'r2', 'r1', 'r0'])
    })
    it('listPhanHoiChiTiet trả cauHoi/traLoi và cùng cursor; gioiHan đúng bằng số dòng → tiep=null', async () => {
      await db.insertPhanHoi({ id: 'a', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: { q1: ['o1'] } })
      await db.insertPhanHoi({ id: 'b', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      const kq = await db.listPhanHoiChiTiet('u', 'u/page:p1', { gioiHan: 2, sau: null })
      expect(kq.phanHoi.map((p) => p.id)).toEqual(['b', 'a'])
      expect(kq.phanHoi[1].traLoi).toEqual({ q1: ['o1'] })
      expect(kq.tiep).toBeNull()
      expect((await db.listPhanHoiChiTiet('ke-la', 'u/page:p1', { gioiHan: 2, sau: null })).phanHoi).toEqual([])
    })
    it('xoá vĩnh viễn doc xoá kèm phản hồi', async () => {
      await db.storeDocument('u/page:p1', new Uint8Array([1, 2]))
      await db.insertPhanHoi({ id: 'r1', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      await db.deleteDocumentWithSnapshots('u/page:p1')
      expect(await db.demPhanHoi('u/page:p1')).toBe(0)
    })
    it('xoaPhanHoiCuaDocs: xoá theo lô cả phản hồi lẫn mốc đã xem, chỉ của owner, trả số hàng phản hồi đã xoá', async () => {
      await db.insertPhanHoi({ id: 'r1', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      await db.insertPhanHoi({ id: 'r2', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      await db.insertPhanHoi({ id: 'r3', docName: 'u/page:p2', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      await db.insertPhanHoi({ id: 'r4', docName: 'u/page:p3', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      await db.danhDauDaXem('u', 'u/page:p1')
      expect(await db.xoaPhanHoiCuaDocs('ke-la', ['u/page:p1'])).toBe(0)
      expect(await db.xoaPhanHoiCuaDocs('u', [])).toBe(0)
      expect(await db.xoaPhanHoiCuaDocs('u', ['u/page:p1', 'u/page:p2', 'u/page:khong-co'])).toBe(3)
      expect(await db.demPhanHoi('u/page:p1')).toBe(0)
      expect(await db.demPhanHoi('u/page:p2')).toBe(0)
      expect(await db.demPhanHoi('u/page:p3')).toBe(1)
      // Mốc đã xem đi theo phản hồi: phản hồi mới nộp sau này (trang tái sinh
      // cùng id) phải được đếm là chưa xem, không bị mốc cũ che.
      await db.insertPhanHoi({ id: 'r5', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      expect(await db.demChuaXem('u')).toEqual(expect.arrayContaining([{ docName: 'u/page:p1', so: 1 }]))
    })
    it('thu hồi link công khai KHÔNG xoá phản hồi đã nộp (không FK)', async () => {
      await db.insertPublicLink('a', 'u/page:p1', 'u', 'A', null, 'form')
      await db.insertPhanHoi({ id: 'r1', docName: 'u/page:p1', owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      expect(await db.deletePublicLink('a', 'u')).toBe(true)
      expect(await db.demPhanHoi('u/page:p1')).toBe(1)
    })
    it('listForms: form mở/đóng, link trang có phản hồi và doc đã thu hồi còn phản hồi; link trang không phản hồi KHÔNG hiện; owner khác không thấy', async () => {
      await db.insertPublicLink('mo', 'u/page:mo', 'u', 'Mở', null, 'form')
      await db.insertPublicLink('dong', 'u/page:dong', 'u', 'Đóng', '📝', 'form')
      await db.updatePublicLinkCauHinh('dong', 'u', { dongNhan: true })
      await db.insertPublicLink('trang', 'u/page:trang', 'u', 'Trang', null)
      await db.insertPublicLink('trang-ph', 'u/page:trang-ph', 'u', 'Trang có PH', null)
      await db.insertPublicLink('ke', 'ke/page:x', 'ke', 'Kẻ', null, 'form')
      for (const [id, doc] of [['a', 'u/page:mo'], ['b', 'u/page:mo'], ['c', 'u/page:trang-ph'], ['d', 'u/page:thu-hoi']] as const) {
        await db.insertPhanHoi({ id, docName: doc, owner: 'u', ten: null, email: null, cauHoi, traLoi: {} })
      }
      const ds = await db.listForms('u')
      const theoDoc = new Map(ds.map((f) => [f.docName, f]))
      expect([...theoDoc.keys()].sort()).toEqual(['u/page:dong', 'u/page:mo', 'u/page:thu-hoi', 'u/page:trang-ph'])
      expect(theoDoc.get('u/page:mo')).toMatchObject({ slug: 'mo', cheDo: 'form', dongNhan: false, soPhanHoi: 2 })
      expect(theoDoc.get('u/page:dong')).toMatchObject({ slug: 'dong', icon: '📝', cheDo: 'form', dongNhan: true, soPhanHoi: 0 })
      expect(theoDoc.get('u/page:trang-ph')).toMatchObject({ slug: 'trang-ph', cheDo: 'trang', soPhanHoi: 1 })
      expect(theoDoc.get('u/page:thu-hoi')).toMatchObject({ slug: null, cheDo: null, title: '', icon: null, createdAt: null, soPhanHoi: 1 })
      expect(await db.listForms('ke')).toHaveLength(1)
      // Giá trị che_do lạ trong DB phải chuẩn hoá về 'trang' như `mapPublicLink`,
      // không lọt nguyên chuỗi lạ ra `FormRow.cheDo` (kiểu nói `CheDoLink | null` mà runtime là 'la').
      await (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })
        ._queryForTest("UPDATE public_links SET che_do = 'la' WHERE slug = 'trang-ph'", [])
      expect((await db.listForms('u')).find((f) => f.docName === 'u/page:trang-ph')?.cheDo).toBe('trang')
    })
  })

  describe('F4 thông báo — mốc gửi, chat_id, đã xem', () => {
    const q = (sql: string, gia: unknown[] = []) =>
      (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })._queryForTest(sql, gia)
    const nop = (id: string, docName: string, ten: string | null = null, email: string | null = null) =>
      db.insertPhanHoi({ id, docName, owner: 'leo', ten, email, cauHoi: [], traLoi: {} })
    // Phản hồi "nộp trong quá khứ" (trước mọi mốc đã xem): `insertPhanHoi` luôn
    // ghi now() của server nên lùi `nop_luc` bằng SQL sau khi chèn.
    const nopQuaKhu = async (id: string, docName: string) => {
      await nop(id, docName)
      await q('UPDATE form_phan_hoi SET nop_luc = $1::timestamptz WHERE id = $2', ['2000-01-01T00:00:00.000Z', id])
    }

    it('link mới có thongBao=true; PATCH thongBao qua updatePublicLinkCauHinh; listForms/readPublicLinkBySlug trả thongBao', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'F1', null, 'form')
      expect((await db.readPublicLinkBySlug('s1'))?.thongBao).toBe(true)
      expect(await db.updatePublicLinkCauHinh('s1', 'leo', { thongBao: false })).toBe(true)
      expect((await db.readPublicLinkBySlug('s1'))?.thongBao).toBe(false)
      expect((await db.listForms('leo'))[0]?.thongBao).toBe(false)
    })

    it('layThongBaoCho: chỉ form bật + chủ có chat_id + có phản hồi sau mốc; nguoi ≤ 5; mocMoiTho giữ micro giây; gửi xong không trả lại', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'Khảo sát', null, 'form')
      await db.insertPublicLink('s2', 'leo/page:p2', 'leo', 'Tắt', null, 'form')
      await db.insertPublicLink('s3', 'an/page:p3', 'an', 'Không chat', null, 'form')
      await db.insertPublicLink('s4', 'leo/page:p4', 'leo', 'Form thứ hai', null, 'form')
      await db.insertPublicLink('s5', 'leo/page:p5', 'leo', 'Không có phản hồi mới', null, 'form')
      await db.updatePublicLinkCauHinh('s2', 'leo', { thongBao: false })
      await db.luuTelegramChatId('leo', '123')
      // Mốc của mọi form leo vừa bị luuTelegramChatId đặt = now(); lùi mốc s1 về quá khứ để phản hồi dưới đây "mới hơn mốc".
      await q("UPDATE public_links SET thong_bao_gui_luc = now() - interval '1 hour' WHERE slug IN ('s1','s2','s4','s5')")
      await q("UPDATE public_links SET thong_bao_gui_luc = now() - interval '1 hour' WHERE slug = 's3'")
      for (let i = 0; i < 7; i++) await nop(`r${i}`, 'leo/page:p1', i === 0 ? 'An' : null, i === 0 ? 'an@x.vn' : null)
      await nop('t1', 'leo/page:p2')
      await nop('u1', 'leo/page:p4', 'Bình', null)
      await nop('u2', 'leo/page:p4')
      await q("INSERT INTO form_phan_hoi (id, doc_name, owner, ten, email, cau_hoi, tra_loi) VALUES ('k1','an/page:p3','an',NULL,NULL,'[]','{}')")
      // Ép một dòng có micro giây lẻ để bắt bẫy Date cắt về mili giây.
      await q("UPDATE form_phan_hoi SET nop_luc = date_trunc('milliseconds', now()) + interval '1 millisecond 456 microseconds' WHERE id = 'r6'")

      // Hai form cùng đủ điều kiện về trong MỘT lượt, mỗi form đếm/liệt kê riêng
      // (một câu LATERAL thay N+1 — mutant "quên WHERE theo doc" sẽ đếm chéo).
      const ds = await db.layThongBaoCho()
      expect(ds.map((d) => d.docName)).toEqual(['leo/page:p1', 'leo/page:p4'])
      expect(ds[1]).toMatchObject({ title: 'Form thứ hai', so: 2, nguoi: [{ ten: 'Bình', email: null }, { ten: null, email: null }] })
      const t = ds[0]!
      expect(t).toMatchObject({ title: 'Khảo sát', owner: 'leo', chatId: '123', so: 7 })
      expect(t.nguoi).toHaveLength(SO_NGUOI_TRONG_TIN)
      expect(t.nguoi[0]).toEqual({ ten: 'An', email: 'an@x.vn' })
      expect(t.mocMoiTho).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/)
      expect(t.mocMoiTho.endsWith('456Z')).toBe(true)

      await db.datMocThongBao('leo/page:p1', t.mocMoiTho)
      await db.datMocThongBao('leo/page:p4', ds[1]!.mocMoiTho)
      expect(await db.layThongBaoCho()).toEqual([])
      // Mốc không lùi: gọi lại với mốc cũ hơn không đổi gì.
      await db.datMocThongBao('leo/page:p1', '2000-01-01T00:00:00.000000Z')
      expect(await db.layThongBaoCho()).toEqual([])
    })

    it('luuTelegramChatId: upsert; null xoá; đặt chat_id reset mốc MỌI form của owner, không đụng owner khác', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'A', null, 'form')
      await db.insertPublicLink('s9', 'an/page:p9', 'an', 'B', null, 'form')
      await q("UPDATE public_links SET thong_bao_gui_luc = '2000-01-01'")
      expect(await db.docTelegramChatId('leo')).toBeNull()
      await db.luuTelegramChatId('leo', '-100')
      expect(await db.docTelegramChatId('leo')).toBe('-100')
      await db.luuTelegramChatId('leo', '7')
      expect(await db.docTelegramChatId('leo')).toBe('7')
      await nop('r1', 'leo/page:p1')
      await q("INSERT INTO form_phan_hoi (id, doc_name, owner, ten, email, cau_hoi, tra_loi, nop_luc) VALUES ('k1','an/page:p9','an',NULL,NULL,'[]','{}','2001-01-01')")
      await db.luuTelegramChatId('an', '5')
      // leo: mốc đã reset về now() lúc lưu chat_id (TRƯỚC r1) → r1 vẫn mới hơn mốc → có thông báo.
      // an: mốc reset về now() SAU k1 (2001) → k1 không còn "mới" → không thông báo.
      expect((await db.layThongBaoCho()).map((d) => d.owner)).toEqual(['leo'])
      await db.luuTelegramChatId('leo', null)
      expect(await db.docTelegramChatId('leo')).toBeNull()
      expect(await db.layThongBaoCho()).toEqual([])
    })

    it('PATCH thongBao=true reset mốc; thongBao=false giữ mốc', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'A', null, 'form')
      await db.luuTelegramChatId('leo', '1')
      await q("UPDATE public_links SET thong_bao_gui_luc = '2000-01-01'")
      await nop('r1', 'leo/page:p1')
      await db.updatePublicLinkCauHinh('s1', 'leo', { thongBao: false })
      expect(await db.layThongBaoCho()).toEqual([])
      // `layThongBaoCho` lọc `thong_bao = false` ở WHERE nên không phân biệt được
      // "tắt giữ mốc" với "tắt cũng reset mốc" — đọc thẳng cột để bắt mutant bỏ
      // guard `if (patch.thongBao)` (luôn push `thong_bao_gui_luc = now()`).
      const raw = new pg.Pool({ connectionString: url as string })
      try {
        const moc = await raw.query<{ thong_bao_gui_luc: Date }>(
          "SELECT thong_bao_gui_luc FROM public_links WHERE slug = 's1'",
        )
        expect(moc.rows[0]?.thong_bao_gui_luc.toISOString()).toBe('2000-01-01T00:00:00.000Z')
      } finally {
        await raw.end()
      }
      await db.updatePublicLinkCauHinh('s1', 'leo', { thongBao: true })
      expect(await db.layThongBaoCho()).toEqual([])
      await nop('r2', 'leo/page:p1')
      expect((await db.layThongBaoCho())[0]?.so).toBe(1)
    })

    it('demChuaXem / danhDauDaXem: chưa có hàng = tất cả; sau đánh dấu = 0; phản hồi mới sau mốc đếm lại', async () => {
      await nop('r1', 'leo/page:p1')
      await nop('r2', 'leo/page:p1')
      await nop('r3', 'leo/page:p2')
      expect((await db.demChuaXem('leo')).sort((a, b) => a.docName.localeCompare(b.docName))).toEqual([
        { docName: 'leo/page:p1', so: 2 }, { docName: 'leo/page:p2', so: 1 },
      ])
      expect(await db.demChuaXem('an')).toEqual([])
      await db.danhDauDaXem('leo', 'leo/page:p1')
      expect(await db.demChuaXem('leo')).toEqual([{ docName: 'leo/page:p2', so: 1 }])
      await nop('r4', 'leo/page:p1')
      expect((await db.demChuaXem('leo')).find((d) => d.docName === 'leo/page:p1')?.so).toBe(1)
      await db.danhDauDaXem('leo', 'leo/page:p1')
      expect((await db.demChuaXem('leo')).find((d) => d.docName === 'leo/page:p1')).toBeUndefined()
    })

    // `PATCH da-xem` tạo hàng cho mọi pageId hợp lệ → thu hồi link mà
    // không còn phản hồi thì hàng đó mồ côi vĩnh viễn (không đường nào dọn).
    // Còn phản hồi thì GIỮ mốc: "khong-con-form" vẫn hiện trong modal, badge phải đúng.
    it('deletePublicLink dọn form_da_xem khi doc không còn phản hồi; còn phản hồi thì giữ mốc', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'A', null, 'form')
      await db.insertPublicLink('s2', 'leo/page:p2', 'leo', 'B', null, 'form')
      await db.danhDauDaXem('leo', 'leo/page:p1')
      await db.danhDauDaXem('leo', 'leo/page:p2')
      await nop('r2', 'leo/page:p2')
      await db.danhDauDaXem('leo', 'leo/page:p2')
      expect(await db.deletePublicLink('s1', 'leo')).toBe(true)
      expect(await db.deletePublicLink('s2', 'leo')).toBe(true)
      // p1: mốc đã bị dọn → phản hồi nộp "trong quá khứ" vẫn là chưa xem (cùng mẹo ca dưới).
      await nopQuaKhu('r1', 'leo/page:p1')
      // p2: mốc còn → r3 cũ hơn mốc, vẫn "đã xem".
      await nopQuaKhu('r3', 'leo/page:p2')
      expect(await db.demChuaXem('leo')).toEqual([{ docName: 'leo/page:p1', so: 1 }])
    })

    it('deleteDocumentWithSnapshots dọn form_da_xem cùng doc_name', async () => {
      await db.storeDocument('leo/page:p1', new Uint8Array([1]))
      await nop('r1', 'leo/page:p1')
      await db.danhDauDaXem('leo', 'leo/page:p1')
      await db.deleteDocumentWithSnapshots('leo/page:p1')
      // Phản hồi mới có nop_luc TRONG QUÁ KHỨ: nếu hàng form_da_xem cũ (xem_luc = now) còn
      // sót thì r2 bị coi là "đã xem" (0); dọn đúng thì r2 là chưa xem (1) — giết mutant bỏ DELETE.
      await nopQuaKhu('r2', 'leo/page:p1')
      expect(await db.demChuaXem('leo')).toEqual([{ docName: 'leo/page:p1', so: 1 }])
    })
  })

  describe('F2 chia sẻ đích danh — pham_vi, danh sách mời, nộp một lần', () => {
    const cauHoi = [
      { blockId: 'q1', key: 'k', prompt: 'Câu 1?', kind: 'text' as const, options: [], unit: '', scaleMax: 5, batBuoc: false },
    ]
    const nop = (id: string, docName: string, nguoiDungId: string | null, phamViLucNop: 'cong_khai' | 'dich_danh' = 'dich_danh') =>
      db.insertPhanHoi({ id, docName, owner: 'leo', ten: null, email: null, cauHoi, traLoi: {}, nguoiDungId, phamViLucNop })

    it('link mới pham_vi=cong_khai; PATCH phamVi; readPublicLinkBySlug/listPublicLinks/listForms đều trả phamVi', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'A', null, 'form')
      expect((await db.readPublicLinkBySlug('s1'))?.phamVi).toBe('cong_khai')
      expect(await db.updatePublicLinkCauHinh('s1', 'leo', { phamVi: 'dich_danh' })).toBe(true)
      expect((await db.readPublicLinkBySlug('s1'))?.phamVi).toBe('dich_danh')
      expect((await db.listPublicLinks('leo'))[0]?.phamVi).toBe('dich_danh')
      expect((await db.listForms('leo'))[0]?.phamVi).toBe('dich_danh')
      // Giá trị lạ trong DB → fail-closed về 'dich_danh' (thà chặn nhầm hơn mở nhầm).
      await (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })
        ._queryForTest("UPDATE public_links SET pham_vi = 'la' WHERE slug = 's1'", [])
      expect((await db.readPublicLinkBySlug('s1'))?.phamVi).toBe('dich_danh')
    })

    it('datDanhSachMoi thay cả mảng (LWW), docDanhSachMoi theo thứ tự mời, duocMoi so đúng chuỗi đã chuẩn hoá', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'A', null)
      await db.datDanhSachMoi('leo/page:p1', ['b@x.vn', 'a@x.vn'])
      expect(await db.docDanhSachMoi('leo/page:p1')).toEqual(['b@x.vn', 'a@x.vn'])
      expect(await db.duocMoi('leo/page:p1', 'a@x.vn')).toBe(true)
      expect(await db.duocMoi('leo/page:p1', 'c@x.vn')).toBe(false)
      await db.datDanhSachMoi('leo/page:p1', ['c@x.vn'])
      expect(await db.docDanhSachMoi('leo/page:p1')).toEqual(['c@x.vn'])
      expect(await db.duocMoi('leo/page:p1', 'a@x.vn')).toBe(false)
      await db.datDanhSachMoi('leo/page:p1', [])
      expect(await db.docDanhSachMoi('leo/page:p1')).toEqual([])
    })

    it('thu hồi link (deletePublicLink) và xoá vĩnh viễn doc đều xoá danh sách mời trong cùng transaction', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'A', null)
      await db.datDanhSachMoi('leo/page:p1', ['a@x.vn'])
      expect(await db.deletePublicLink('s1', 'leo')).toBe(true)
      expect(await db.docDanhSachMoi('leo/page:p1')).toEqual([])
      await db.storeDocument('leo/page:p2', new Uint8Array([1]))
      await db.insertPublicLink('s2', 'leo/page:p2', 'leo', 'B', null)
      await db.datDanhSachMoi('leo/page:p2', ['a@x.vn'])
      await db.deleteDocumentWithSnapshots('leo/page:p2')
      expect(await db.docDanhSachMoi('leo/page:p2')).toEqual([])
    })

    it('listChiaSeVoiToi: chỉ link dich_danh có email tôi, kèm chuEmail (null khi chủ không có hàng nguoi_dung), mới mời trước', async () => {
      const luc = new Date('2026-09-15T00:00:00Z')
      await db.upsertNguoiDung({ id: 'leo', email: 'leo@x.vn', role: 'admin' }, luc)
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'Riêng 1', '📘', 'form')
      await db.insertPublicLink('s2', 'leo/page:p2', 'leo', 'Công khai', null)
      await db.insertPublicLink('s3', 'cu/page:p3', 'cu', 'Chủ cũ', null)
      await db.insertPublicLink('s4', 'leo/page:p4', 'leo', 'Riêng, không mời tôi', null)
      await db.updatePublicLinkCauHinh('s1', 'leo', { phamVi: 'dich_danh' })
      await db.updatePublicLinkCauHinh('s3', 'cu', { phamVi: 'dich_danh' })
      await db.updatePublicLinkCauHinh('s4', 'leo', { phamVi: 'dich_danh' })
      await db.datDanhSachMoi('leo/page:p1', ['an@x.vn'])
      await db.datDanhSachMoi('leo/page:p2', ['an@x.vn']) // cong_khai → không lộ trong voi-toi
      await db.datDanhSachMoi('cu/page:p3', ['an@x.vn'])
      await db.datDanhSachMoi('leo/page:p4', ['khac@x.vn'])
      // Mốc mời đặt TƯỜNG MINH: `now()` cố định suốt transaction
      // và hai lượt `datDanhSachMoi` liên tiếp có thể rơi vào cùng micro giây —
      // thứ tự chèn không phải là thứ tự `moi_luc`. s1 mời SAU s3 nên phải đứng trước.
      await (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })
        ._queryForTest("UPDATE chia_se_dich_danh SET moi_luc = CASE doc_name WHEN 'leo/page:p1' THEN '2026-09-15T02:00:00Z'::timestamptz ELSE '2026-09-15T01:00:00Z'::timestamptz END", [])
      const ds = await db.listChiaSeVoiToi('an@x.vn')
      expect(ds.map((d) => d.slug)).toEqual(['s1', 's3'])
      expect(ds[0]).toEqual({ slug: 's1', docName: 'leo/page:p1', title: 'Riêng 1', icon: '📘', cheDo: 'form', chuEmail: 'leo@x.vn' })
      expect(ds[1]?.chuEmail).toBeNull()
    })

    it('listDocNameLinkRieng: chỉ doc_name link dich_danh CỦA owner đó (không lẫn cong_khai, không lẫn owner khác)', async () => {
      await db.insertPublicLink('s1', 'leo/page:p1', 'leo', 'Riêng', null)
      await db.insertPublicLink('s2', 'leo/page:p2', 'leo', 'Công khai', null)
      await db.insertPublicLink('s3', 'cu/page:p3', 'cu', 'Riêng của người khác', null)
      await db.updatePublicLinkCauHinh('s1', 'leo', { phamVi: 'dich_danh' })
      await db.updatePublicLinkCauHinh('s3', 'cu', { phamVi: 'dich_danh' })
      expect(await db.listDocNameLinkRieng('leo')).toEqual(['leo/page:p1'])
      expect(await db.listDocNameLinkRieng('khong-co')).toEqual([])
    })

    it('listNguoiDung: id + email theo email; daNop; unique index chặn nộp lần hai CHỈ với dich_danh', async () => {
      const luc = new Date('2026-09-15T00:00:00Z')
      await db.upsertNguoiDung({ id: 'U2', email: 'b@x.vn', role: 'user' }, luc)
      await db.upsertNguoiDung({ id: 'U1', email: 'a@x.vn', role: 'user' }, luc)
      expect(await db.listNguoiDung()).toEqual([{ id: 'U1', email: 'a@x.vn' }, { id: 'U2', email: 'b@x.vn' }])

      expect(await db.daNop('leo/page:p1', 'U1')).toBe(false)
      await nop('r1', 'leo/page:p1', 'U1')
      expect(await db.daNop('leo/page:p1', 'U1')).toBe(true)
      await expect(nop('r2', 'leo/page:p1', 'U1')).rejects.toMatchObject({ code: '23505' })
      // Khách vãng lai (null) không bị unique; cong_khai + có id cũng không bị.
      await nop('r3', 'leo/page:p1', null)
      await nop('r4', 'leo/page:p1', null)
      await nop('r5', 'leo/page:p1', 'U2', 'cong_khai')
      await nop('r6', 'leo/page:p1', 'U2', 'cong_khai')
      // daNop cùng vị từ với index: nộp lúc cong_khai không tính (chủ đổi sang dich_danh sau đó không chặn oan).
      expect(await db.daNop('leo/page:p1', 'U2')).toBe(false)
      const trang = await db.listPhanHoi('leo', 'leo/page:p1', { gioiHan: 10, sau: null })
      expect(trang.phanHoi.find((p) => p.id === 'r1')?.nguoiDungId).toBe('U1')
      expect(trang.phanHoi.find((p) => p.id === 'r3')?.nguoiDungId).toBeNull()
      expect((await db.readPhanHoi('leo', 'leo/page:p1', 'r5'))?.nguoiDungId).toBe('U2')
      // `phamViLucNop` là snapshot pham_vi LÚC NỘP, không
      // phải trạng thái link hiện tại — r1 nộp lúc dich_danh, r5 nộp lúc cong_khai.
      expect(trang.phanHoi.find((p) => p.id === 'r1')?.phamViLucNop).toBe('dich_danh')
      expect(trang.phanHoi.find((p) => p.id === 'r5')?.phamViLucNop).toBe('cong_khai')
    })
  })

  describe('files + file_refs + gc_moc', () => {
    const bytes = new Uint8Array([1, 2, 3])
    const ref = (fileId: string, pageId: string, nguon: 'xong' | 'quet' | 'backfill' = 'xong', taskId: string | null = 't1'): FileRefMoi => ({
      fileId, owner: 'leo', pageId, videoId: 'dQw4w9WgXcQ', giong: 'alloy', taskId, nguon,
    })

    it('insertFile ghi sha256; timFileTheoHash chỉ khớp cùng owner; sumFileBytesToanBo', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a.m4a', bytes, 'abc')
      await db.insertFile('f2', 'bob', 'audio/mp4', 'b.m4a', bytes, 'abc')
      expect(await db.timFileTheoHash('leo', 'abc')).toEqual({ id: 'f1', name: 'a.m4a', mime: 'audio/mp4', size: 3 })
      expect(await db.timFileTheoHash('ai', 'abc')).toBeNull()
      expect(await db.sumFileBytesToanBo()).toBe(6)
    })

    it('locFileCuaOwner trả đúng id tồn tại VÀ thuộc owner', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.insertFile('f2', 'bob', 'audio/mp4', 'b', bytes, null)
      expect(await db.locFileCuaOwner('leo', ['f1', 'f2', 'x'])).toEqual(['f1'])
      expect(await db.locFileCuaOwner('leo', [])).toEqual([])
    })

    it('ghiFileRefs: chèn theo (file_id, page_id), bỏ qua id không có trong files (không ném FK)', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.ghiFileRefs([ref('f1', 'p1'), ref('da-xoa', 'p1')])
      expect(await db.layMoiFileRefs()).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1' }])
      await db.xoaFileRefsTheoTask('t1')
      expect(await db.layMoiFileRefs()).toEqual([])
    })

    // `ghiFileRefs` KHÔNG bao giờ ghi đè hàng đã có. Nếu nó
    // dời `task_id` sang task mới, một lượt re-dub trúng dedupe sha256 (cùng
    // file id) rồi `ghiDoc` hỏng sẽ khiến rollback `xoaFileRefsTheoTask` xoá
    // mất ref HỢP LỆ của trang — file sống bị GC sau 30 ngày.
    it('ghiFileRefs: hàng đã có giữ nguyên task_id/nguon; rollback của task sau KHÔNG xoá nó', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.ghiFileRefs([ref('f1', 'p1', 'xong', 't1')])
      await db.ghiFileRefs([ref('f1', 'p1', 'quet', 't2')])
      await db.xoaFileRefsTheoTask('t2')
      expect(await db.layMoiFileRefs()).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1' }])
      await db.xoaFileRefsTheoTask('t1')
      expect(await db.layMoiFileRefs()).toEqual([])
    })

    // Ca thứ hai: hàng có sẵn do GC ghi (`nguon 'quet'`, `task_id NULL`).
    // `ghiFileRefs` của một task sau không được nhận nó làm của mình, nếu không
    // rollback `store_failed` sẽ xoá ref của một trang vẫn đang hiện file.
    it('ghiFileRefs: hàng do GC ghi (task_id NULL) không bị task sau nhận, rollback không xoá', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.ghiFileRefs([ref('f1', 'p1', 'quet', null)])
      await db.ghiFileRefs([ref('f1', 'p1', 'xong', 't2')])
      await db.xoaFileRefsTheoTask('t2')
      expect(await db.layMoiFileRefs()).toEqual([{ fileId: 'f1', owner: 'leo', pageId: 'p1' }])
    })

    it('dongBoFileRefsCuaTrang: xoá ref thừa, chèn ref thiếu (chỉ file tồn tại), GIỮ task_id của ref đã có', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.insertFile('f2', 'leo', 'audio/mp4', 'b', bytes, null)
      await db.insertFile('f3', 'leo', 'audio/mp4', 'c', bytes, null)
      await db.ghiFileRefs([ref('f1', 'p1', 'xong', 'tx'), ref('f3', 'p1', 'xong', 'tx')])
      await db.dongBoFileRefsCuaTrang('leo', 'p1', [ref('f1', 'p1', 'quet', null), ref('f2', 'p1', 'quet', null), ref('da-xoa', 'p1', 'quet', null)])
      expect((await db.layMoiFileRefs()).map((r) => r.fileId)).toEqual(['f1', 'f2'])
      await db.xoaFileRefsTheoTask('tx')   // f1's row still carries task_id 'tx'
      expect((await db.layMoiFileRefs()).map((r) => r.fileId)).toEqual(['f2'])
    })

    it('layFileAudio chỉ trả audio/* của owner kèm refs; layAudioKhongRef; xoaFiles chỉ xoá của owner và cascade refs', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a.m4a', bytes, 'h1')
      await db.insertFile('f2', 'leo', 'audio/mp4', 'b.m4a', bytes, null)
      await db.insertFile('img', 'leo', 'image/png', 'i.png', bytes, null)
      await db.insertFile('f3', 'bob', 'audio/mp4', 'c', bytes, null)
      await db.ghiFileRefs([ref('f1', 'p1')])
      const rows = await db.layFileAudio('leo')
      expect(rows.map((r) => r.id).sort()).toEqual(['f1', 'f2'])
      expect(rows.find((r) => r.id === 'f1')!.refs).toEqual([{ pageId: 'p1', videoId: 'dQw4w9WgXcQ', giong: 'alloy' }])
      expect(rows.find((r) => r.id === 'f2')!.refs).toEqual([])
      expect((await db.layAudioKhongRef()).map((r) => r.id).sort()).toEqual(['f2', 'f3'])
      expect(await db.xoaFiles('leo', ['f1', 'f3', 'nope'])).toEqual(['f1'])
      expect(await db.layMoiFileRefs()).toEqual([])
      expect(await db.readFile('f3')).not.toBeNull()
    })

    // `GET /api/files` suy tiêu đề/độ sống của ref từ workspace
    // của CHÍNH owner đang gọi, nên một ref của người khác trỏ vào file của tôi
    // sẽ hiện thành một dòng "trang chết, không tiêu đề" trong danh sách của
    // tôi — rò cả sự tồn tại lẫn pageId của họ. Join phải kẹp `r.owner`.
    it('layFileAudio KHÔNG liệt kê ref của owner khác trỏ vào file của tôi', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a.m4a', bytes, null)
      await db.ghiFileRefs([ref('f1', 'p1')])
      await db.ghiFileRefs([{ fileId: 'f1', owner: 'bob', pageId: 'pb', videoId: null, giong: null, taskId: null, nguon: 'quet' }])
      const rows = await db.layFileAudio('leo')
      expect(rows.map((r) => r.id)).toEqual(['f1'])
      expect(rows[0].refs).toEqual([{ pageId: 'p1', videoId: 'dQw4w9WgXcQ', giong: 'alloy' }])
    })

    it('danhDauDaThay + xoaFileAudioCu: chỉ audio quá mốc bị xoá', async () => {
      const cu = new Date('2026-07-01T00:00:00Z')
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.insertFile('f2', 'leo', 'audio/mp4', 'b', bytes, null)
      await db.insertFile('img', 'leo', 'image/png', 'i', bytes, null)
      await db.danhDauDaThay(['f1', 'img'], cu)
      expect(await db.xoaFileAudioCu(new Date('2026-08-01T00:00:00Z'))).toEqual([{ id: 'f1', size: 3 }])
      expect(await db.readFile('img')).not.toBeNull()
      expect(await db.readFile('f2')).not.toBeNull()
    })

    it('gc_moc: null khi chưa có, ghi đè khi ghi lại', async () => {
      expect(await db.docMocGc('file_refs')).toBeNull()
      await db.ghiMocGc('file_refs', new Date('2026-09-01T00:00:00Z'))
      await db.ghiMocGc('file_refs', new Date('2026-09-02T00:00:00Z'))
      expect((await db.docMocGc('file_refs'))?.toISOString()).toBe('2026-09-02T00:00:00.000Z')
    })

    it('listDocumentsSau lọc theo mẫu tên và mốc, kèm data; LIMIT cắt lô', async () => {
      await db.storeDocument('leo/page:a', new Uint8Array([1]))
      await db.storeDocument('leo/workspace', new Uint8Array([2]))
      await db.storeDocument('leo/page:b', new Uint8Array([3]))
      const tatCa = await db.listDocumentsSau(null, '%/page:%', 100)
      expect(tatCa.map((r) => r.name)).toEqual(['leo/page:a', 'leo/page:b'])
      expect(Array.from(tatCa[0].data)).toEqual([1])
      expect((await db.listDocumentsSau(null, '%/page:%', 1)).map((r) => r.name)).toEqual(['leo/page:a'])
      // Mốc so bằng `>=` — hàng có `updated_at` ĐÚNG BẰNG mốc
      // phải quay lại. Với `>` (kể cả kèm date_trunc), một trang persist cùng
      // mili giây với max của lô nhưng sau lượt SELECT rơi khỏi mọi lô sau.
      expect((await db.listDocumentsSau(tatCa[1].updatedAt, '%/page:%', 100)).map((r) => r.name))
        .toEqual(['leo/page:b'])
      expect(await db.listDocumentsSau(new Date(tatCa[1].updatedAt.getTime() + 1000), '%/page:%', 100)).toEqual([])
    })

    it('deleteDocumentWithSnapshots xoá cả refs của trang đó', async () => {
      await db.storeDocument('leo/page:p1', new Uint8Array([1]))
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.ghiFileRefs([ref('f1', 'p1'), ref('f1', 'p2')])
      await db.deleteDocumentWithSnapshots('leo/page:p1')
      expect((await db.layMoiFileRefs()).map((r) => r.pageId)).toEqual(['p2'])
    })

    it('layFileChuaHash + ghiHashFile (backfill); boQua loại id đã băm lỗi ngay trong truy vấn', async () => {
      await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
      await db.insertFile('f2', 'leo', 'audio/mp4', 'b', bytes, 'h')
      await db.insertFile('f3', 'leo', 'audio/mp4', 'c', bytes, null)
      expect((await db.layFileChuaHash(20, [])).map((r) => r.id).sort()).toEqual(['f1', 'f3'])
      expect((await db.layFileChuaHash(20, ['f1'])).map((r) => r.id)).toEqual(['f3'])
      await db.ghiHashFile('f1', 'h1')
      await db.ghiHashFile('f3', 'h3')
      expect(await db.layFileChuaHash(20, [])).toEqual([])
    })

    describe('kho lồng tiếng dùng chung', () => {
      const H = 'h-bang'
      const refKho = (fileId: string, pageId: string, owner = 'leo'): FileRefMoi =>
        ({ fileId, owner, pageId, videoId: 'dQw4w9WgXcQ', giong: 'alloy', taskId: null, nguon: 'xong' })
      const tim = (truPageId = 'pB') => db.timNguonDubtrack('leo', 'dQw4w9WgXcQ', 'alloy', H, truPageId)

      it('schema boots twice on the same database', async () => {
        const db2 = await createDb(url as string)
        await db2.end()
      })

      it('timNguonDubtrack: groups file ids per page, newest page first; NULL hash, other voice/video never match', async () => {
        for (const id of ['f1', 'f2', 'f3', 'f4']) await db.insertFile(id, 'leo', 'audio/mp4', id, bytes, null)
        await db.ghiFileRefs([refKho('f2', 'pA'), refKho('f1', 'pA')])
        await db.datBangHashChoRefs('leo', 'pA', ['f1', 'f2'], H)
        await db.ghiFileRefs([refKho('f3', 'pC')])
        await (db as unknown as { _queryForTest(sql: string, gia: unknown[]): Promise<void> })._queryForTest("UPDATE file_refs SET created_at = now() + interval '1 minute' WHERE page_id = 'pC'", [])
        await db.datBangHashChoRefs('leo', 'pC', ['f3'], H)
        await db.ghiFileRefs([refKho('f4', 'pD')]) // no hash
        await db.ghiFileRefs([{ ...refKho('f4', 'pE'), giong: 'nova' }])
        await db.datBangHashChoRefs('leo', 'pE', ['f4'], H)
        expect(await tim()).toEqual([{ pageId: 'pC', fileIds: ['f3'] }, { pageId: 'pA', fileIds: ['f1', 'f2'] }])
        expect(await db.timNguonDubtrack('leo', 'AAAAAAAAAAA', 'alloy', H, 'pB')).toEqual([])
      })

      it('timNguonDubtrack excludes the requesting page, other owners, and own refs to another owner\'s file', async () => {
        await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
        await db.insertFile('fb', 'bob', 'audio/mp4', 'b', bytes, null)
        await db.ghiFileRefs([refKho('f1', 'pA'), refKho('fb', 'pX', 'bob'), refKho('f1', 'pY', 'bob'), refKho('fb', 'pZ')])
        await db.datBangHashChoRefs('leo', 'pA', ['f1'], H)
        await db.datBangHashChoRefs('bob', 'pX', ['fb'], H)
        await db.datBangHashChoRefs('bob', 'pY', ['f1'], H)
        await db.datBangHashChoRefs('leo', 'pZ', ['fb'], H)
        expect(await tim('pA')).toEqual([])
        expect(await tim()).toEqual([{ pageId: 'pA', fileIds: ['f1'] }])
      })

      it('deleted file cascades its ref away → no match', async () => {
        await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
        await db.ghiFileRefs([refKho('f1', 'pA')])
        await db.datBangHashChoRefs('leo', 'pA', ['f1'], H)
        await db.xoaFiles('leo', ['f1'])
        expect(await tim()).toEqual([])
      })

      it('ref writers keep bang_hash; datBangHashChoRefs with null clears it; only the named files of that page change', async () => {
        await db.insertFile('f1', 'leo', 'audio/mp4', 'a', bytes, null)
        await db.insertFile('f2', 'leo', 'audio/mp4', 'b', bytes, null)
        await db.ghiFileRefs([refKho('f1', 'pA'), refKho('f2', 'pA')])
        await db.datBangHashChoRefs('leo', 'pA', ['f1'], H)
        await db.ghiFileRefs([refKho('f1', 'pA')])
        await db.dongBoFileRefsCuaTrang('leo', 'pA', [refKho('f1', 'pA'), refKho('f2', 'pA')])
        expect(await tim()).toEqual([{ pageId: 'pA', fileIds: ['f1'] }])
        await db.datBangHashChoRefs('bob', 'pA', ['f1'], null)
        expect(await tim()).toEqual([{ pageId: 'pA', fileIds: ['f1'] }])
        await db.datBangHashChoRefs('leo', 'pA', ['f1'], null)
        expect(await tim()).toEqual([])
      })

      it('taoTask: default cho without hash; reuse task born dang_chay with hash and source page', async () => {
        await db.taoTask({ id: 't1', username: 'leo', loai: 'long_tieng', pageId: 'pB', prompt: '' })
        expect((await db.layTask('leo', 't1'))?.bangHash).toBeNull()
        await db.taoTask({ id: 't2', username: 'leo', loai: 'long_tieng', pageId: 'pB', prompt: '', trangThai: 'dang_chay', bangHash: H, dungLaiTu: 'pA' })
        const t2 = await db.layTask('leo', 't2')
        expect([t2?.trangThai, t2?.bangHash]).toEqual(['dang_chay', H])
        expect((await db.layTasksCho('leo')).map((t) => t.id)).toEqual(['t1'])
        const client = new pg.Client({ connectionString: url })
        await client.connect()
        try {
          const r = await client.query('SELECT dung_lai_tu, claimed_at FROM agent_tasks WHERE id = $1', ['t2'])
          expect(r.rows[0].dung_lai_tu).toBe('pA')
          expect(r.rows[0].claimed_at).not.toBeNull()
        } finally {
          await client.end()
        }
      })
    })

    describe('giong_local — danh sách giọng TTS local', () => {
      const a = { id: 'a', ten: 'Giọng A', moTa: 'nữ miền Bắc' }
      const b = { id: 'b', ten: 'Giọng B', moTa: '' }

      it('empty table → []', async () => {
        expect(await db.docGiongLocal()).toEqual([])
      })

      it('thayGiongLocal replaces (not merges) and keeps the given order', async () => {
        await db.thayGiongLocal([b, a])
        expect(await db.docGiongLocal()).toEqual([b, a])
        await db.thayGiongLocal([a, b])
        expect(await db.docGiongLocal()).toEqual([a, b])
        await db.thayGiongLocal([b])
        expect(await db.docGiongLocal()).toEqual([b])
        expect(await db.coGiongLocal(a.id)).toBe(false)
        expect(await db.coGiongLocal(b.id)).toBe(true)
      })

      it('thayGiongLocal is idempotent', async () => {
        await db.thayGiongLocal([b])
        await db.thayGiongLocal([b])
        expect(await db.docGiongLocal()).toEqual([b])
      })

      it('two concurrent thayGiongLocal calls serialize instead of colliding on the primary key', async () => {
        // Bảng phải có sẵn hàng để DELETE của lượt sau chờ khoá, và hai danh sách phải trùng id để INSERT va khoá chính.
        await db.thayGiongLocal([a])
        // Danh sách dài kéo giao dịch đủ lâu để hai lượt thực sự chồng nhau.
        const lap = (ten: string) => Array.from({ length: 30 }, (_, i) => ({ id: `g${i}`, ten, moTa: '' }))
        const l2 = lap('Giọng L2')
        const l3 = lap('Giọng L3')
        await Promise.all([db.thayGiongLocal(l2), db.thayGiongLocal(l3)])
        const ds = await db.docGiongLocal()
        expect([l2, l3]).toContainEqual(ds)
      })
    })
  })

  describe('dubbing_demo', () => {
    const ghim = (id: string, owner: string, pageId: string) => db.ghimDemo({ id, owner, pageId, videoId: 'dQw4w9WgXcQ' })

    it('ghim moi roi ghim lai cung id', async () => {
      expect(await ghim('d1', 'leo', 'p1')).toEqual({ id: 'd1', moi: true })
      expect(await ghim('d2', 'leo', 'p1')).toEqual({ id: 'd1', moi: false })
      expect(await db.listDemo(10)).toHaveLength(1)
    })

    it('re-pinning a page with another video keeps the id and order, and stores the new video', async () => {
      await ghim('d1', 'leo', 'p1')
      await ghim('d2', 'leo', 'p2')
      expect(await db.ghimDemo({ id: 'd3', owner: 'leo', pageId: 'p1', videoId: 'AAAAAAAAAAA' })).toEqual({ id: 'd1', moi: false })
      expect(await db.listDemo(10)).toEqual([
        { id: 'd1', owner: 'leo', pageId: 'p1', videoId: 'AAAAAAAAAAA', thuTu: 1 },
        { id: 'd2', owner: 'leo', pageId: 'p2', videoId: 'dQw4w9WgXcQ', thuTu: 2 },
      ])
    })

    it('thu tu tang dan', async () => {
      await ghim('d1', 'leo', 'p1')
      await ghim('d2', 'leo', 'p2')
      await ghim('d3', 'khac', 'p3')
      const ds = await db.listDemo(10)
      expect(ds.map((d) => [d.id, d.thuTu])).toEqual([['d1', 1], ['d2', 2], ['d3', 3]])
      expect(ds[0]).toEqual({ id: 'd1', owner: 'leo', pageId: 'p1', videoId: 'dQw4w9WgXcQ', thuTu: 1 })
    })

    it('bo ghim chi cua chu', async () => {
      await ghim('d1', 'leo', 'p1')
      expect(await db.boGhimDemo('khac', 'd1')).toBe(false)
      expect(await db.docDemo('d1')).not.toBeNull()
      expect(await db.boGhimDemo('leo', 'd1')).toBe(true)
      expect(await db.docDemo('d1')).toBeNull()
    })

    it('listDemoCuaChu loc theo owner', async () => {
      await ghim('d1', 'leo', 'p1')
      await ghim('d2', 'khac', 'p2')
      expect((await db.listDemoCuaChu('leo')).map((d) => d.id)).toEqual(['d1'])
    })

    it('listDemo ton trong gioi han', async () => {
      await ghim('d1', 'leo', 'p1')
      await ghim('d2', 'leo', 'p2')
      await ghim('d3', 'leo', 'p3')
      expect(await db.listDemo(2)).toHaveLength(2)
    })
  })
})

// Không cần Postgres: `mapAgentTask` là ranh giới DUY NHẤT nơi hàng thô của
// Postgres thành `AgentTask`, nên invariant "task lỗi thì LUÔN có thông báo"
// phải được ép ở đây. Trước đây kiểu để `loi: string | null` cho mọi trạng
// thái, nên mỗi nơi tiêu thụ tự chống null lấy — `src/ai/guiTaskNen.ts` phải
// viết `kq.loi ?? 'không rõ'`, và không gì bắt được nơi thứ hai quên làm vậy.
describe('mapAgentTask — invariant của trạng thái lỗi', () => {
  const hangTho = {
    id: 't1', page_id: 'p1', prompt: 'viết bài', loai: 'viet_bai',
    created_at: new Date('2026-08-27T00:00:00Z'), du_lieu: null, bang_hash: null,
  }

  it('trạng thái lỗi mà cột loi NULL vẫn ra thông báo đọc được', () => {
    const t = mapAgentTask({ ...hangTho, trang_thai: 'loi', loi: null })
    expect(t.trangThai).toBe('loi')
    // Hàng như vậy dựng được bằng tay trong DB (hoặc bởi bản server cũ hơn) —
    // không có nhánh nào của code hiện tại tạo ra nó, nhưng kiểu thì hứa là
    // có, nên chỗ duy nhất giữ được lời hứa là đây.
    if (t.trangThai === 'loi') expect(t.loi.length).toBeGreaterThan(0)
  })

  it('trạng thái lỗi có thông báo thì giữ nguyên', () => {
    const t = mapAgentTask({ ...hangTho, trang_thai: 'loi', loi: 'Flywheel không phản hồi' })
    if (t.trangThai === 'loi') expect(t.loi).toBe('Flywheel không phản hồi')
  })

  it('trạng thái chưa kết thúc thì loi là null, kể cả khi cột còn sót giá trị', () => {
    for (const tt of ['cho', 'dang_chay', 'xong'] as const) {
      const t = mapAgentTask({ ...hangTho, trang_thai: tt, loi: 'rác còn sót' })
      expect(t.trangThai).toBe(tt)
      expect(t.loi).toBeNull()
    }
  })
})
