import { describe, expect, it } from 'vitest'
import { loadConfig } from './config.js'

const envDu = {
  BASE_URL: 'https://notes.example.com',
  DATABASE_URL: 'postgres://unused',
  PUBLIC_SHELL_PATH: './public.html',
}

describe('loadConfig', () => {
  it('đủ biến bắt buộc → config với mặc định port 8787, dataDir /var/lib/notion-test', () => {
    const config = loadConfig(envDu)
    expect(config.port).toBe(8787)
    expect(config.dataDir).toBe('/var/lib/notion-test')
    expect(config.databaseUrl).toBe('postgres://unused')
    expect(config.collabPort).toBe(8788)
  })
  it('thiếu DATABASE_URL → ném kèm TÊN biến thiếu', () => {
    expect(() => loadConfig({ ...envDu, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/)
  })
  it('COLLAB_PORT ghi đè được', () => {
    expect(loadConfig({ ...envDu, COLLAB_PORT: '9001' }).collabPort).toBe(9001)
  })
  it('COLLAB_PORT hỏng → ném', () => {
    expect(() => loadConfig({ ...envDu, COLLAB_PORT: 'abc' })).toThrow(/COLLAB_PORT/)
    expect(() => loadConfig({ ...envDu, COLLAB_PORT: '0' })).toThrow(/COLLAB_PORT/)
    expect(() => loadConfig({ ...envDu, COLLAB_PORT: '70000' })).toThrow(/COLLAB_PORT/)
  })
  it('CORS_ORIGINS mặc định rỗng, đọc được danh sách, sai định dạng → ném', () => {
    expect(loadConfig(envDu).corsOrigins).toEqual([])
    expect(loadConfig({ ...envDu, CORS_ORIGINS: 'https://app.example.com' }).corsOrigins).toEqual(['https://app.example.com'])
    expect(() => loadConfig({ ...envDu, CORS_ORIGINS: 'https://app.example.com/x' })).toThrow(/CORS_ORIGINS/)
  })
  it('PORT/DATA_DIR ghi đè được', () => {
    const config = loadConfig({ ...envDu, PORT: '9000', DATA_DIR: '/tmp/nt' })
    expect(config.port).toBe(9000)
    expect(config.dataDir).toBe('/tmp/nt')
  })
  it('env thiếu cả ba SSO_* vẫn nạp được — SSO là việc của plugin, lõi không đòi', () => {
    expect(() => loadConfig(envDu)).not.toThrow()
    expect('sso' in loadConfig(envDu)).toBe(false)
  })
  it('trần mặc định 200 MB / 500 trang / 100 link; ghi đè được; giá trị hỏng → ném', () => {
    expect(loadConfig(envDu).tran).toEqual({
      tepMb: 200,
      tepMbHeThong: 1024,
      trang: 500,
      linkCongKhai: 100,
      phanHoiMoiForm: 1000,
      longTiengNgay: 3,
    })
    expect(loadConfig({ ...envDu, TRAN_TRANG_MOI_USER: '7' }).tran.trang).toBe(7)
    expect(() => loadConfig({ ...envDu, TRAN_TEP_MB_MOI_USER: '0' })).toThrow(/TRAN_TEP_MB_MOI_USER/)
    expect(() => loadConfig({ ...envDu, TRAN_LINK_CONG_KHAI_MOI_USER: 'x' })).toThrow(/TRAN_LINK_CONG_KHAI_MOI_USER/)
  })
  it('TRAN_LONG_TIENG_NGAY_MOI_USER mặc định 3, đọc env', () => {
    expect(loadConfig(envDu).tran.longTiengNgay).toBe(3)
    expect(loadConfig({ ...envDu, TRAN_LONG_TIENG_NGAY_MOI_USER: '5' }).tran.longTiengNgay).toBe(5)
    expect(() => loadConfig({ ...envDu, TRAN_LONG_TIENG_NGAY_MOI_USER: '0' })).toThrow()
  })
  it('NOTIONRAY_LANG: vắng hoặc rỗng → en; vi (trim) → vi; giá trị khác → lỗi', () => {
    expect(loadConfig(envDu).ngonNguTin).toBe('en')
    expect(loadConfig({ ...envDu, NOTIONRAY_LANG: '' }).ngonNguTin).toBe('en')
    expect(loadConfig({ ...envDu, NOTIONRAY_LANG: 'vi' }).ngonNguTin).toBe('vi')
    expect(loadConfig({ ...envDu, NOTIONRAY_LANG: ' vi ' }).ngonNguTin).toBe('vi')
    for (const sai of ['VI', 'vi-VN', 'fr']) {
      expect(() => loadConfig({ ...envDu, NOTIONRAY_LANG: sai })).toThrow(/NOTIONRAY_LANG/)
    }
  })
  it('DUBBING_MO_CHO_USER chỉ bật với "1"', () => {
    expect(loadConfig(envDu).dubbingMoChoUser).toBe(false)
    expect(loadConfig({ ...envDu, NOTIONRAY_DUBBING: '1', DUBBING_MO_CHO_USER: '1' }).dubbingMoChoUser).toBe(true)
    // Module off: opening it to users has nothing to open.
    expect(loadConfig({ ...envDu, DUBBING_MO_CHO_USER: '1' }).dubbingMoChoUser).toBe(false)
    expect(loadConfig({ ...envDu, DUBBING_MO_CHO_USER: 'true' }).dubbingMoChoUser).toBe(false)
  })
  it('TRAN_PHAN_HOI_MOI_FORM mặc định 1000, đọc được từ env', () => {
    expect(loadConfig(envDu).tran.phanHoiMoiForm).toBe(1000)
    expect(loadConfig({ ...envDu, TRAN_PHAN_HOI_MOI_FORM: '5' }).tran.phanHoiMoiForm).toBe(5)
  })
  it('TRAN_TEP_MB_HE_THONG mặc định 1024, đọc được từ env', () => {
    expect(loadConfig(envDu).tran.tepMbHeThong).toBe(1024)
    expect(loadConfig({ ...envDu, TRAN_TEP_MB_HE_THONG: '2048' }).tran.tepMbHeThong).toBe(2048)
  })
  it('PORT hỏng (không phải số) → ném kèm /PORT/', () => {
    expect(() => loadConfig({ ...envDu, PORT: 'abc' })).toThrow(/PORT/)
  })
  it('PORT âm → ném', () => {
    expect(() => loadConfig({ ...envDu, PORT: '-1' })).toThrow(/PORT/)
  })
  it('PORT thập phân → ném', () => {
    expect(() => loadConfig({ ...envDu, PORT: '8787.5' })).toThrow(/PORT/)
  })
  it('PORT vượt max (65535) → ném', () => {
    expect(() => loadConfig({ ...envDu, PORT: '65536' })).toThrow(/PORT/)
  })
  it('PORT rỗng → dùng mặc định 8787', () => {
    const config = loadConfig({ ...envDu, PORT: '' })
    expect(config.port).toBe(8787)
  })
  it('thiếu PUBLIC_SHELL_PATH → ném kèm TÊN biến thiếu', () => {
    // KHÔNG có giá trị mặc định là có chủ đích: mặc định './public.html' sẽ
    // khiến production âm thầm phục vụ vỏ NGUỒN (trỏ /src/public/main-public.tsx,
    // không tồn tại sau build) — hỏng mà không báo. Thà không khởi động được.
    expect(() => loadConfig({ ...envDu, PUBLIC_SHELL_PATH: undefined })).toThrow(/PUBLIC_SHELL_PATH/)
  })
  it('TELEGRAM_BOT_TOKEN thiếu/rỗng → null (tắt kênh); có → trim', () => {
    expect(loadConfig(envDu).telegramBotToken).toBeNull()
    expect(loadConfig({ ...envDu, TELEGRAM_BOT_TOKEN: '  ' }).telegramBotToken).toBeNull()
    expect(loadConfig({ ...envDu, TELEGRAM_BOT_TOKEN: ' 123:abc ' }).telegramBotToken).toBe('123:abc')
  })

  describe('task webhook', () => {
    const TRIGGER = 'trigger_11111111-1111-4111-8111-111111111111'
    const URL_MOI = `https://agent.example.test/api/webhooks/${TRIGGER}`
    // Concatenated so the secret-scan sensor does not flag the fixture itself.
    const BI_MAT = 'cfg-' + 'task-' + 'secret-' + '0002'

    it('both unset or blank → null (nothing is pushed)', () => {
      expect(loadConfig(envDu).taskWebhook).toBeNull()
      expect(loadConfig({ ...envDu, TASK_WEBHOOK_URL: ' ', TASK_WEBHOOK_SECRET: '' }).taskWebhook).toBeNull()
    })
    it('both set → url, trigger id (last path segment) and secret', () => {
      expect(loadConfig({ ...envDu, TASK_WEBHOOK_URL: ` ${URL_MOI} `, TASK_WEBHOOK_SECRET: ` ${BI_MAT} ` }).taskWebhook)
        .toEqual({ url: URL_MOI, triggerId: TRIGGER, secret: BI_MAT })
    })
    it('only one of the two → config error that never echoes the secret', () => {
      expect(() => loadConfig({ ...envDu, TASK_WEBHOOK_URL: URL_MOI })).toThrow(/TASK_WEBHOOK_SECRET/)
      let thongBao = ''
      try {
        loadConfig({ ...envDu, TASK_WEBHOOK_SECRET: BI_MAT })
      } catch (e) {
        thongBao = (e as Error).message
      }
      expect(thongBao).toMatch(/TASK_WEBHOOK_URL/)
      expect(thongBao).not.toContain(BI_MAT)
    })
    it('a URL that is not …/api/webhooks/trigger_<uuid> → config error without the secret', () => {
      for (const sai of ['khong-phai-url', 'https://agent.example.test/api/webhooks/', `https://agent.example.test/api/webhooks/${TRIGGER}/`, 'https://agent.example.test/api/webhooks/trigger_xyz']) {
        let thongBao = ''
        try {
          loadConfig({ ...envDu, TASK_WEBHOOK_URL: sai, TASK_WEBHOOK_SECRET: BI_MAT })
        } catch (e) {
          thongBao = (e as Error).message
        }
        expect(thongBao, sai).toMatch(/TASK_WEBHOOK_URL/)
        expect(thongBao).not.toContain(BI_MAT)
      }
    })
  })
})

describe('loadConfig BIND_HOST', () => {
  it('BIND_HOST: vắng/rỗng → 127.0.0.1; IP (trim) → giữ; không phải IP → lỗi nêu tên biến', () => {
    expect(loadConfig(envDu).bindHost).toBe('127.0.0.1')
    expect(loadConfig({ ...envDu, BIND_HOST: '' }).bindHost).toBe('127.0.0.1')
    expect(loadConfig({ ...envDu, BIND_HOST: '  ' }).bindHost).toBe('127.0.0.1')
    expect(loadConfig({ ...envDu, BIND_HOST: '0.0.0.0' }).bindHost).toBe('0.0.0.0')
    expect(loadConfig({ ...envDu, BIND_HOST: ' 0.0.0.0 ' }).bindHost).toBe('0.0.0.0')
    expect(loadConfig({ ...envDu, BIND_HOST: '::' }).bindHost).toBe('::')
    for (const sai of ['localhost', '0.0.0.0:8787', 'abc']) {
      expect(() => loadConfig({ ...envDu, BIND_HOST: sai })).toThrow(/BIND_HOST/)
    }
  })
})
