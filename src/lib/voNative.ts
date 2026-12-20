// Phát hiện vỏ Capacitor. Cầu native tiêm `window.Capacitor` trước mọi script của
// trang; đọc nó trực tiếp để bundle web không phải import @capacitor/core.
declare global {
  interface Window {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string }
  }
}

export function laVoNative(): boolean {
  try {
    return window.Capacitor?.isNativePlatform?.() === true
  } catch {
    return false
  }
}

export function nenNative(): 'android' | 'ios' | null {
  try {
    const nen = window.Capacitor?.getPlatform?.()
    return nen === 'android' || nen === 'ios' ? nen : null
  } catch {
    return null
  }
}
