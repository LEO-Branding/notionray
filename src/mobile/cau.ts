// Cầu tới plugin Capacitor. Chỉ module này import @capacitor/*, và nó chỉ được
// nạp qua import() động: plugin proxy chỉ tồn tại sau khi registerPlugin của
// @capacitor/core chạy, và bundle eager của web không được chứa chúng.
import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'

export interface CauNative {
  moTrinhDuyet(url: string): Promise<void>
  dongTrinhDuyet(): Promise<void>
  /** Gọi `fn` khi app quay lại: deep link (url) hoặc resume (null). Trả hàm huỷ đăng ký. */
  ngheQuayLai(fn: (deepLink: string | null) => void): () => void
}

export function taoCauNative(): CauNative {
  return {
    moTrinhDuyet: (url) => Browser.open({ url }),
    dongTrinhDuyet: () => Browser.close(),
    ngheQuayLai(fn) {
      const dangKy = [
        App.addListener('appUrlOpen', (e) => fn(e.url)),
        App.addListener('resume', () => fn(null)),
      ]
      return () => {
        for (const h of dangKy) {
          h.then((x) => x.remove()).catch((error: unknown) => console.warn('[mobile] Could not remove an app listener.', error))
        }
      }
    },
  }
}
