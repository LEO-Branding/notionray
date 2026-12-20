import { describe, it, expect, afterEach, vi } from 'vitest'
import * as Y from 'yjs'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { request } from 'node:http'
import { connect as ketNoiTcp } from 'node:net'
import { choPhepOriginWs } from './cors.js'
import { isAllowedDocumentName, parseDocumentName, createCollabServer } from './collab.js'
import type { DocumentStore } from './db.js'

// DocumentStore trong RAM cho test — không cần Postgres
function memStore(): DocumentStore & { map: Map<string, Uint8Array> } {
  const map = new Map<string, Uint8Array>()
  return {
    map,
    async fetchDocument(name) {
      return map.get(name) ?? null
    },
    async storeDocument(name, data) {
      map.set(name, data)
    },
  }
}

const PORT = 18788
const url = `ws://127.0.0.1:${PORT}`

describe('isAllowedDocumentName', () => {
  it('chấp nhận workspace và page:<id> hợp lệ của CHÍNH chủ, từ chối phần còn lại', () => {
    expect(isAllowedDocumentName('leo/workspace', 'leo')).toBe(true)
    expect(isAllowedDocumentName('leo/page:abc-123_XY', 'leo')).toBe(true)
    expect(isAllowedDocumentName('leo/page:', 'leo')).toBe(false)
    expect(isAllowedDocumentName('leo/page:a/b', 'leo')).toBe(false)
    expect(isAllowedDocumentName('leo/khac', 'leo')).toBe(false)
    expect(isAllowedDocumentName('leo/page:' + 'a'.repeat(65), 'leo')).toBe(false)
    // Tên cũ (chưa migrate) không còn hợp lệ — nếu không, client cũ vẫn ghi
    // vào vùng không có chủ và owner-scoping thành trang trí.
    expect(isAllowedDocumentName('workspace', 'leo')).toBe(false)
    expect(isAllowedDocumentName('page:abc', 'leo')).toBe(false)
  })

  it('owner kiểu better-auth có chữ hoa mở được doc của chính mình', () => {
    const id = 'Ab3xYz9Qw8Er7Ty6Ui5Op4As3Df2Gh1J'
    expect(isAllowedDocumentName(`${id}/workspace`, id)).toBe(true)
    expect(isAllowedDocumentName(`${id}/page:p1`, id.toLowerCase())).toBe(false)
  })

  it('token của người này KHÔNG mở được tài liệu của người khác', () => {
    expect(isAllowedDocumentName('mai/workspace', 'leo')).toBe(false)
    expect(isAllowedDocumentName('mai/page:bi-mat', 'leo')).toBe(false)
    // Cả các mẹo lách tiền tố
    expect(isAllowedDocumentName('leo-khac/workspace', 'leo')).toBe(false)
    expect(isAllowedDocumentName('mai/leo/workspace', 'leo')).toBe(false)
  })

  it('owner "." / ".." không phải tên doc hợp lệ — cùng chốt với kiemTraUserId (userId.ts)', () => {
    expect(parseDocumentName('./workspace')).toBeNull()
    expect(parseDocumentName('../workspace')).toBeNull()
    expect(isAllowedDocumentName('../page:a', '..')).toBe(false)
  })
  it('parseDocumentName tách đúng chủ sở hữu và tên doc', () => {
    expect(parseDocumentName('leo/page:x')).toEqual({ owner: 'leo', doc: 'page:x' })
    expect(parseDocumentName('leo/workspace')).toEqual({ owner: 'leo', doc: 'workspace' })
    expect(parseDocumentName('workspace')).toBeNull()
  })
})

describe('collab server (socket thật)', () => {
  let server: ReturnType<typeof createCollabServer> | null = null
  afterEach(async () => {
    await server?.destroy()
    server = null
  })

  /**
   * `dungChungSocket`: nếu mỗi `connect()` tự tạo socket RIÊNG thì không ca nào
   * khoá được bug provider bị từ chối còn attach vẫn gửi update qua socket
   * DÙNG CHUNG, làm server đóng cả kết nối. Truyền cùng một `HocuspocusProviderWebsocket` cho hai lần gọi
   * để mô phỏng đúng cách docManager.ts multiplex nhiều doc trên một socket.
   */
  async function choToi(dk: () => boolean, loi: string, ms = 4000): Promise<void> {
    const t0 = Date.now()
    while (!dk()) {
      if (Date.now() - t0 > ms) throw new Error(`${loi} trong ${ms}ms`)
      await new Promise((r) => setTimeout(r, 20))
    }
  }

  function connect(docName: string, token: string, dungChungSocket?: HocuspocusProviderWebsocket) {
    const doc = new Y.Doc()
    const socket = dungChungSocket ?? new HocuspocusProviderWebsocket({ url })
    const provider = new HocuspocusProvider({ websocketProvider: socket, name: docName, document: doc, token })
    provider.attach()
    return { doc, provider, socket }
  }


  function thuUpgrade(headers: Record<string, string>): Promise<number> {
    return new Promise((resolve) => {
      const req = request({
        host: '127.0.0.1',
        port: PORT,
        path: '/sync',
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
          ...headers,
        },
      })
      req.on('upgrade', (_res, socket) => {
        socket.destroy()
        resolve(101)
      })
      req.on('response', (res) => {
        res.resume()
        resolve(res.statusCode ?? -1)
      })
      req.on('error', () => resolve(-1))
      req.end()
    })
  }

  it('upgrade /sync kiểm Origin: không Origin, cùng host, baseUrl → 101; origin lạ → 403 và server vẫn sống', async () => {
    const store = memStore()
    server = createCollabServer({
      store,
      verifyToken: async (t) => (t === 'khoá-đúng' ? 'leo' : null),
      choPhepOrigin: (o, h) => choPhepOriginWs(o, h, { baseUrl: 'https://notes.example.com', corsOrigins: [] }),
      port: PORT,
    })
    await server.listen()
    expect(await thuUpgrade({})).toBe(101)
    expect(await thuUpgrade({ Origin: `http://127.0.0.1:${PORT}` })).toBe(101)
    expect(await thuUpgrade({ Origin: 'https://notes.example.com' })).toBe(101)
    expect(await thuUpgrade({ Origin: 'https://evil.example.net' })).toBe(403)
    const a = connect('leo/workspace', 'khoá-đúng')
    await choToi(() => a.provider.synced, 'provider synced sau khi từ chối origin lạ')
    a.provider.destroy()
    a.socket.destroy()
  })

  it('origin lạ rồi client cắt ngang bằng RST → không có lỗi socket nào thoát ra, server vẫn nhận upgrade', async () => {
    const thoat: unknown[] = []
    const batLoi = (e: unknown) => thoat.push(e)
    process.on('uncaughtException', batLoi)
    try {
      server = createCollabServer({
        store: memStore(),
        verifyToken: async () => null,
        choPhepOrigin: (o, h) => choPhepOriginWs(o, h, { baseUrl: 'https://notes.example.com', corsOrigins: [] }),
        port: PORT,
      })
      await server.listen()
      const yeuCau =
        'GET /sync HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
        'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nOrigin: https://evil.example.net\r\n\r\n'
      for (let i = 0; i < 30; i++) {
        await new Promise<void>((xong) => {
          const c = ketNoiTcp(PORT, '127.0.0.1', () => {
            c.write(yeuCau)
            setTimeout(() => {
              c.resetAndDestroy()
              xong()
            }, i % 3)
          })
          c.on('error', () => xong())
        })
      }
      await new Promise((r) => setTimeout(r, 300))
      expect(thoat).toEqual([])
      expect(await thuUpgrade({})).toBe(101)
    } finally {
      process.off('uncaughtException', batLoi)
    }
  })

  it(
    '2 client cùng doc hội tụ qua server; store nhận bytes sau debounce',
    async () => {
      const store = memStore()
      server = createCollabServer({ store, verifyToken: async (t) => (t === 'khoá-đúng' ? 'leo' : null), choPhepOrigin: () => true, port: PORT })
      await server.listen()
      const a = connect('leo/page:t1', 'khoá-đúng')
      const b = connect('leo/page:t1', 'khoá-đúng')
      a.doc.getMap('m').set('x', 1)
      // chờ hội tụ tối đa 5s
      await new Promise<void>((resolve, reject) => {
        const t0 = Date.now()
        const timer = setInterval(() => {
          if (b.doc.getMap('m').get('x') === 1) {
            clearInterval(timer)
            resolve()
          } else if (Date.now() - t0 > 5000) {
            clearInterval(timer)
            reject(new Error('không hội tụ trong 5s'))
          }
        }, 50)
      })
      // Convergence qua WebSocket tách biệt với persist debounce (2000ms) của
      // extension-database — phải chờ riêng để bắt lỗi wiring fetch/store.
      await new Promise<void>((resolve, reject) => {
        const t0 = Date.now()
        const timer = setInterval(() => {
          const data = store.map.get('leo/page:t1')
          if (data !== undefined && data.length > 0) {
            clearInterval(timer)
            resolve()
          } else if (Date.now() - t0 > 4000) {
            clearInterval(timer)
            reject(new Error('store không nhận bytes sau debounce trong 4s'))
          }
        }, 100)
      })
      expect(store.map.get('leo/page:t1')).toBeDefined()
      expect(store.map.get('leo/page:t1')!.length).toBeGreaterThan(0)

      a.provider.destroy()
      b.provider.destroy()
      a.socket.destroy()
      b.socket.destroy()
    },
    12_000,
  )

  // `clientConnection.onClose` của Hocuspocus KHÔNG flush
  // debounce khi `getConnectionsCount()` còn > 0 — và direct connection của
  // agent CÓ đếm. Client đóng tab trong lúc agent giữ direct connection cho
  // một PUT bị từ chối → timer debounce của client còn treo → `disconnect()`
  // của agent thay timer đó bằng lượt store immediately với context CỦA AGENT
  // (`khongGhi`), `clientsCount` lúc này = 0. Luật "bỏ qua khi 0 client" sẽ
  // bỏ luôn 2 s chữ cuối của người dùng rồi unload doc. Ca này tái hiện đúng
  // thứ tự đó qua socket thật; phải store vì doc còn update chưa persist.
  it(
    'client đóng tab khi agent đang giữ direct connection `khongGhi` → update cuối của client VẪN được store',
    async () => {
      const store = memStore()
      server = createCollabServer({ store, verifyToken: async (t) => (t === 'khoá-đúng' ? 'leo' : null), choPhepOrigin: () => true, port: PORT })
      await server.listen()
      const a = connect('leo/page:t2', 'khoá-đúng')
      await choToi(() => a.provider.synced, 'provider chưa synced')
      const docServer = server.hocuspocus.documents.get('leo/page:t2')!
      const agent = await server.hocuspocus.openDirectConnection('leo/page:t2', { khongGhi: true })
      a.doc.getMap('m').set('x', 1)
      await choToi(() => docServer.getMap('m').get('x') === 1, 'server chưa nhận update')
      expect(store.map.get('leo/page:t2')).toBeUndefined()
      a.provider.destroy()
      a.socket.destroy()
      await choToi(() => docServer.getConnectionsCount() === 1, 'client chưa rút')
      await agent.disconnect()
      const bytes = store.map.get('leo/page:t2')
      expect(bytes, 'store phải nhận update cuối của client').toBeDefined()
      const kiem = new Y.Doc()
      Y.applyUpdate(kiem, bytes!)
      expect(kiem.getMap('m').get('x')).toBe(1)
    },
    10_000,
  )

  it('token sai → không bao giờ synced', async () => {
    const store = memStore()
    server = createCollabServer({ store, verifyToken: async () => null, choPhepOrigin: () => true, port: PORT })
    await server.listen()
    const a = connect('leo/page:t2', 'sai')
    let failed = false
    a.provider.on('authenticationFailed', () => {
      failed = true
    })
    await new Promise((r) => setTimeout(r, 1500))
    expect(failed).toBe(true)
    a.provider.destroy()
    a.socket.destroy()
  })

  it('token đúng nhưng tên doc không hợp lệ → bị chặn qua socket thật', async () => {
    const store = memStore()
    server = createCollabServer({ store, verifyToken: async (t) => (t === 'khoá-đúng' ? 'leo' : null), choPhepOrigin: () => true, port: PORT })
    await server.listen()
    const a = connect('khac', 'khoá-đúng')
    let failed = false
    a.provider.on('authenticationFailed', () => {
      failed = true
    })
    await new Promise((r) => setTimeout(r, 1500))
    expect(failed).toBe(true)
    a.provider.destroy()
    a.socket.destroy()
  })

  it('khoá hợp lệ của người này KHÔNG mở được tài liệu người khác, và không đọc được byte nào', async () => {
    const store = memStore()
    // Dữ liệu có sẵn của "mai" — nếu chặn hỏng, leo sẽ nhận được nội dung này.
    store.map.set('mai/page:rieng-tu', new Uint8Array([1, 2, 3]))
    server = createCollabServer({ store, verifyToken: async (t) => (t === 'khoá-leo' ? 'leo' : null), choPhepOrigin: () => true, port: PORT })
    await server.listen()
    const a = connect('mai/page:rieng-tu', 'khoá-leo')
    let failed = false
    a.provider.on('authenticationFailed', () => {
      failed = true
    })
    await new Promise((r) => setTimeout(r, 1500))
    expect(failed).toBe(true)
    expect(a.provider.synced).toBe(false)
    // Y.Doc phía leo vẫn trắng: không có update nào của mai đi qua.
    expect(Y.encodeStateAsUpdate(a.doc).length).toBeLessThanOrEqual(3)
    a.provider.destroy()
    a.socket.destroy()
  })

  // Trần số trang. ĐO THẬT (không suy đoán) rằng client phân biệt
  // được lý do "hết trần" với mọi lý do từ chối khác: @hocuspocus/server chỉ
  // truyền `.reason` của lỗi ném ra, và một `Error` thường không có field đó
  // (rơi về hằng số "permission-denied") — xem docblock `LoiQuaTranTrang` ở
  // collab.ts. Nếu ai đó lỡ tay đổi lại thành `throw new Error('qua_tran_trang')`,
  // ca dưới đây phải đỏ.
  it('kiemTaoDoc NÉM (Postgres lỗi tạm) → server console.error lỗi gốc, provider nhận reason "loi_may_chu" chứ KHÔNG phải "permission-denied"', async () => {
    const store = memStore()
    const goc = new Error('pool cạn')
    server = createCollabServer({
      store,
      verifyToken: async (t) => (t === 'khoá-đúng' ? 'leo' : null),
      choPhepOrigin: () => true,
      port: PORT,
      kiemTaoDoc: async () => { throw goc },
    })
    await server.listen()
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const bi = connect('leo/page:x', 'khoá-đúng')
      let reason: string | undefined
      bi.provider.on('authenticationFailed', (ev: { reason: string }) => {
        reason = ev.reason
      })
      await new Promise((r) => setTimeout(r, 1500))
      // Hocuspocus NUỐT lỗi ném trong onAuthenticate (không log) và gửi
      // `error.reason ?? 'permission-denied'` — client sẽ đánh dấu cả socket
      // là khoá hỏng (dính) cho một sự cố DB thoáng qua. Server phải tự log
      // và phát reason riêng để client không kết luận sai.
      expect(reason).toBe('loi_may_chu')
      expect(loiError.mock.calls.some((c) => c.includes(goc))).toBe(true)
      bi.provider.destroy()
      bi.socket.destroy()
    } finally {
      loiError.mockRestore()
    }
  })

  it('vượt trần số trang → provider nhận reason "qua_tran_trang" qua socket thật; doc khác (workspace) vẫn đồng bộ bình thường', async () => {
    const store = memStore()
    server = createCollabServer({
      store,
      verifyToken: async (t) => (t === 'khoá-đúng' ? 'leo' : null),
      choPhepOrigin: () => true,
      port: PORT,
      // Giả lập đã đủ trần: chỉ chặn đúng doc `page:moi`, mọi doc khác đi qua.
      kiemTaoDoc: async (_owner, documentName) =>
        documentName.endsWith('/page:moi')
          ? 'Đã chạm trần 2 trang của tài khoản miễn phí — hãy xoá bớt trang cũ.'
          : null,
    })
    await server.listen()

    const bi = connect('leo/page:moi', 'khoá-đúng')
    let reason: string | undefined
    bi.provider.on('authenticationFailed', (ev: { reason: string }) => {
      reason = ev.reason
    })
    await new Promise((r) => setTimeout(r, 1500))
    expect(reason).toBe('qua_tran_trang')
    bi.provider.destroy()
    bi.socket.destroy()

    // workspace không nằm trong nhánh bị kiemTaoDoc chặn (trả null) — phải mở
    // và đồng bộ bình thường, chứng minh trần chỉ chặn ĐÚNG một doc, không
    // khoá cả kết nối/tài khoản.
    const ws = connect('leo/workspace', 'khoá-đúng')
    let wsFailed = false
    ws.provider.on('authenticationFailed', () => {
      wsFailed = true
    })
    await new Promise<void>((resolve, reject) => {
      const t0 = Date.now()
      const timer = setInterval(() => {
        if (ws.provider.synced) {
          clearInterval(timer)
          resolve()
        } else if (Date.now() - t0 > 3000) {
          clearInterval(timer)
          reject(new Error('workspace không synced trong 3s'))
        }
      }, 50)
    })
    expect(wsFailed).toBe(false)
    ws.provider.destroy()
    ws.socket.destroy()
  })

  // MỘT socket dùng chung, đúng cách docManager.ts multiplex mọi doc của một
  // tài khoản. Ca trước dùng HAI socket riêng nên không bao giờ chạm được bug
  // này: provider bị từ chối
  // (`page:moi`) mà còn `_isAttached` thì `send()` (thư viện, không kiểm
  // `isAuthenticated`) vẫn đẩy Update message của mọi lần sửa Y.Doc tiếp
  // theo qua socket DÙNG CHUNG. Server xếp chúng vào hàng đợi "chưa xác
  // thực" của đúng phiên đó; vượt `maxUnauthenticatedQueueMessages` (mặc
  // định 1000) thì server TERMINATE cả kết nối WebSocket — đóng cả
  // `this.websocket`, kéo theo MỌI doc multiplex trên đó, kể cả `workspace`
  // đang đồng bộ hoàn toàn khoẻ mạnh.
  //
  // ĐO ĐƯỢC: `HocuspocusProviderWebsocket`
  // TỰ RECONNECT sau khi bị server terminate (`shouldConnect` mặc định true).
  // Vì vậy so KẾT QUẢ CUỐI (`ws.provider.synced` sau một khoảng chờ cố định)
  // là đo SAI đại lượng — nó xanh RỖNG RUỘT dù đã có một lượt rớt-kết-nối-
  // rồi-nối-lại thật sự, vì workspace tự đồng bộ lại được. Phải theo dõi
  // TRỰC TIẾP sự kiện 'disconnected' trên `socket` (đã có mặt hay chưa,
  // không phải trạng thái tại một mốc), và đếm số lần `page:moi` bị từ chối
  // — không detach thì sau khi reconnect, `page:moi` auth lại và bị từ chối
  // LẦN NỮA ("reconnect, auth lại, từ chối lại, toast lặp").
  //
  // `provider.detach()` ngay sau khi nhận `authenticationFailed` (mô phỏng
  // đúng lời gọi `open.get(name)?.handle.provider?.detach()` ở
  // `src/collab/docManager.ts`) là thứ NGĂN kịch bản trên: gỡ khỏi socket
  // xong, `send()` thoát sớm ở `if (!this._isAttached) return`, Y.Doc vẫn
  // sửa được cục bộ (offline) nhưng không còn bắn message nào lên dây nữa —
  // không có gì để tràn hàng đợi, socket dùng chung không bao giờ rớt.
  //
  // ĐÃ CHẠY THỬ bỏ dòng `bi.provider.detach()` bên dưới (comment
  // `TAM_THOI_DO_DO`) — ca ĐỎ đúng như dự đoán: server log
  // "unauthenticated message queue length limit exceeded", `tungMatKetNoi`
  // thành `true`, và `page:moi` bị `authenticationFailed` HAI lần (auth ban
  // đầu + auth lại sau khi socket tự reconnect). Bật lại `detach()` thì ca
  // XANH: không rớt kết nối, `page:moi` chỉ bị từ chối đúng MỘT lần.
  it(
    'MỘT socket dùng chung: detach() provider bị từ chối trần → bơm 1200 sửa vào doc đó KHÔNG làm rớt socket dùng chung, không từ chối lặp lại',
    async () => {
      const store = memStore()
      server = createCollabServer({
        store,
        verifyToken: async (t) => (t === 'khoá-đúng' ? 'leo' : null),
        choPhepOrigin: () => true,
        port: PORT,
        kiemTaoDoc: async (_owner, documentName) =>
          documentName.endsWith('/page:moi')
            ? 'Đã chạm trần 2 trang của tài khoản miễn phí — hãy xoá bớt trang cũ.'
            : null,
      })
      await server.listen()

      const socket = new HocuspocusProviderWebsocket({ url })
      const bi = connect('leo/page:moi', 'khoá-đúng', socket)
      const ws = connect('leo/workspace', 'khoá-đúng', socket)

      let soLanTuChoi = 0
      bi.provider.on('authenticationFailed', () => {
        soLanTuChoi += 1
      })
      // Theo dõi TRỰC TIẾP sự kiện rớt kết nối — không suy ra từ trạng thái
      // tại một mốc thời gian (xem lý do ở docblock phía trên).
      let tungMatKetNoi = false
      socket.on('status', (ev: { status: string }) => {
        if (ev.status === 'disconnected') tungMatKetNoi = true
      })

      // Chờ CẢ HAI: page:moi bị từ chối VÀ workspace đã đồng bộ xong — trạng
      // thái xuất phát phải "khoẻ" trước khi bơm tải.
      await new Promise<void>((resolve, reject) => {
        const t0 = Date.now()
        const timer = setInterval(() => {
          if (soLanTuChoi > 0 && ws.provider.synced) {
            clearInterval(timer)
            resolve()
          } else if (Date.now() - t0 > 4000) {
            clearInterval(timer)
            reject(new Error('chưa tới trạng thái xuất phát (từ chối + workspace synced) trong 4s'))
          }
        }, 50)
      })
      expect(soLanTuChoi).toBe(1)
      expect(tungMatKetNoi).toBe(false)

      // Gỡ provider bị từ chối khỏi socket dùng chung — ĐÚNG lời gọi
      // docManager.ts thực hiện. Xoá dòng này để tái hiện bug (xem docblock
      // phía trên).
      bi.provider.detach()

      // Bơm vượt maxUnauthenticatedQueueMessages mặc định (1000) — nếu
      // provider còn attach, đây là đúng số lượng Update message làm server
      // terminate cả kết nối.
      const text = bi.doc.getText('t')
      for (let i = 0; i < 1200; i += 1) {
        bi.doc.transact(() => text.insert(0, 'x'))
      }

      // Cho server/mạng loopback đủ thời gian xử lý lượt bơm (và, nếu bug
      // còn sống, đủ thời gian cho cả vòng terminate→reconnect→auth lại)
      // rồi khẳng định: KHÔNG rớt kết nối, workspace còn synced LIÊN TỤC
      // (không phải "đã kịp tự hồi phục"), và page:moi không bị từ chối
      // thêm lần nào.
      await new Promise((r) => setTimeout(r, 2000))
      expect(tungMatKetNoi).toBe(false)
      expect(ws.provider.synced).toBe(true)
      expect(soLanTuChoi).toBe(1)

      bi.provider.destroy()
      ws.provider.destroy()
      socket.destroy()
    },
    10_000,
  )
})

describe('createCollabServer địa chỉ nghe', () => {
  it('mặc định loopback', () => {
    const s = createCollabServer({ store: memStore(), verifyToken: async () => null, choPhepOrigin: () => true, port: PORT })
    expect(s.configuration.address).toBe('127.0.0.1')
  })
  it('host đổi địa chỉ nghe', () => {
    const s = createCollabServer({ store: memStore(), verifyToken: async () => null, choPhepOrigin: () => true, port: PORT, host: '0.0.0.0' })
    expect(s.configuration.address).toBe('0.0.0.0')
  })
})
