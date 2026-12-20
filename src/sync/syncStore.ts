import { createId } from '../utils/id'

export const SYNC_KEY = 'notion-test:sync'

export interface SyncSettings {
  apiKey: string | null
  /**
   * `id` của chính key đang lưu ở `apiKey`, do `POST /api/keys` trả về cùng
   * lúc. Cần nó để "Tắt sync" thu hồi được key trên server (`DELETE
   * /api/keys/:id`) và để màn quản lý đánh dấu đâu là key của máy này.
   *
   * `null` với máy đã bật sync TRƯỚC bản này: key vẫn sync bình thường, nhưng
   * máy này không biết id của mình nên không tự thu hồi được — nơi gọi phải
   * nói thẳng thay vì im lặng coi như đã thu hồi.
   */
  apiKeyId: string | null
  deviceId: string
  deviceLabel: string | null
}

function defaults(): SyncSettings {
  return { apiKey: null, apiKeyId: null, deviceId: createId(), deviceLabel: null }
}

function persist(settings: SyncSettings): void {
  // localStorage ném được (quota/Safari private) — settings mất thì lần sau
  // reconcile lại từ đầu, không được phép kéo sập phiên làm việc.
  try {
    localStorage.setItem(SYNC_KEY, JSON.stringify(settings))
  } catch (error) {
    console.error('[sync] Could not save sync settings.', error)
  }
}

export function readSyncSettings(): SyncSettings {
  try {
    const raw = localStorage.getItem(SYNC_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<SyncSettings>
      if (typeof parsed.deviceId === 'string' && parsed.deviceId !== '') {
        return {
          apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : null,
          // Migrate nhẹ, cùng lý do deviceLabel: bản ghi cũ chưa có apiKeyId.
          apiKeyId: typeof parsed.apiKeyId === 'string' ? parsed.apiKeyId : null,
          deviceId: parsed.deviceId,
          // Migrate nhẹ: bản ghi cũ (trước khi có deviceLabel) → null.
          deviceLabel: typeof parsed.deviceLabel === 'string' ? parsed.deviceLabel : null,
        }
      }
    }
  } catch (error) {
    console.error('[sync] Sync settings are corrupt — using defaults.', error)
  }
  const fresh = defaults()
  persist(fresh)
  return fresh
}

export function updateSyncSettings(patch: Partial<Omit<SyncSettings, 'deviceId'>>): SyncSettings {
  const next = { ...readSyncSettings(), ...patch }
  persist(next)
  return next
}

/** Gỡ key khỏi máy này. Xoá CẢ `apiKeyId`: để sót id của key cũ thì lần "Tắt
 *  sync" sau sẽ gọi DELETE lên một id không còn tồn tại, trong khi key thật
 *  vẫn sống trên server. */
export function clearApiKey(): void {
  updateSyncSettings({ apiKey: null, apiKeyId: null })
}
