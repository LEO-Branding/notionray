import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SYNC_KEY, clearApiKey, readSyncSettings, updateSyncSettings } from './syncStore'

beforeEach(() => localStorage.clear())

describe('readSyncSettings', () => {
  it('lần đầu: sinh deviceId, deviceLabel null, persist, đọc lại giữ nguyên deviceId', () => {
    const first = readSyncSettings()
    expect(first.apiKey).toBeNull()
    expect(first.deviceId).not.toBe('')
    expect(first.deviceLabel).toBeNull()
    expect(readSyncSettings().deviceId).toBe(first.deviceId)
  })
  it('payload hỏng trong localStorage → về mặc định thay vì ném', () => {
    localStorage.setItem(SYNC_KEY, '{hỏng')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(readSyncSettings().apiKey).toBeNull()
      expect(errorSpy).toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })
  it('bản ghi cũ (trước khi có deviceLabel) → migrate về null', () => {
    const { deviceId } = readSyncSettings()
    localStorage.setItem(
      SYNC_KEY,
      JSON.stringify({ apiKey: 'nk:leo:abc', deviceId, lastSyncedRev: 4, dirty: true }),
    )
    const settings = readSyncSettings()
    expect(settings.apiKey).toBe('nk:leo:abc')
    expect(settings.deviceId).toBe(deviceId)
    expect(settings.deviceLabel).toBeNull()
  })

  // Máy đã bật sync TRƯỚC bản có màn quản lý key không có `apiKeyId`. Đó không
  // phải trạng thái hỏng: key vẫn dùng được để sync, chỉ là máy này không biết
  // id nào là của mình nên không tự thu hồi được — SyncSection phải nói thẳng
  // điều đó thay vì im lặng coi như đã thu hồi.
  it('bản ghi cũ có apiKey nhưng CHƯA có apiKeyId → apiKeyId null, apiKey giữ nguyên', () => {
    const { deviceId } = readSyncSettings()
    localStorage.setItem(
      SYNC_KEY,
      JSON.stringify({ apiKey: 'nk:leo:abc', deviceId, deviceLabel: 'Máy A' }),
    )
    const settings = readSyncSettings()
    expect(settings.apiKey).toBe('nk:leo:abc')
    expect(settings.apiKeyId).toBeNull()
  })

  it('apiKeyId sai kiểu trong localStorage → về null thay vì lọt xuống fetch', () => {
    const { deviceId } = readSyncSettings()
    localStorage.setItem(
      SYNC_KEY,
      JSON.stringify({ apiKey: 'nk:leo:abc', deviceId, apiKeyId: 42 }),
    )
    expect(readSyncSettings().apiKeyId).toBeNull()
  })
})

describe('updateSyncSettings', () => {
  it('patch từng phần, giữ deviceId, persist xuống đĩa', () => {
    const { deviceId } = readSyncSettings()
    const updated = updateSyncSettings({ apiKey: 'nk:leo:abc', deviceLabel: 'Máy A' })
    expect(updated.apiKey).toBe('nk:leo:abc')
    expect(updated.deviceId).toBe(deviceId)
    expect(updated.deviceLabel).toBe('Máy A')
    expect(readSyncSettings()).toEqual(updated)
  })
})

describe('clearApiKey', () => {
  it('xoá key nhưng GIỮ deviceId và deviceLabel', () => {
    const { deviceId } = updateSyncSettings({ apiKey: 'nk:leo:abc', deviceLabel: 'Máy A' })
    clearApiKey()
    const after = readSyncSettings()
    expect(after.apiKey).toBeNull()
    expect(after.deviceId).toBe(deviceId)
    expect(after.deviceLabel).toBe('Máy A')
  })

  // `apiKeyId` phải đi cùng `apiKey`: bỏ sót nó thì lần bật sync sau có key mới
  // nhưng id của key CŨ (đã thu hồi) còn nằm lại, và "Tắt sync" kế tiếp sẽ gọi
  // DELETE lên một id không còn tồn tại trong khi key thật vẫn sống.
  it('xoá luôn apiKeyId', () => {
    updateSyncSettings({ apiKey: 'nk:leo:abc', apiKeyId: 'key-1' })
    clearApiKey()
    expect(readSyncSettings().apiKeyId).toBeNull()
  })
})
