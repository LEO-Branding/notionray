import type { ComponentType } from 'react'
import { serverKhacOrigin } from '../lib/gocServer'
import { chonDangNhap, chonPluginBat, locDangNhap } from './chonPluginBat'
import { docIdBat } from './docIdBat'
import type { CachDangNhap, ClientPlugin } from './kieu'

const modules = import.meta.glob<{ plugin?: ClientPlugin }>('./*/index.ts', { eager: true })

// Id bật mà thiếu thư mục thì client im lặng bỏ qua: việc báo lỗi là của kiểm tra lúc build.
export function layPluginDangBat(): ClientPlugin[] {
  return chonPluginBat(modules, docIdBat())
}

export function layDangNhap(): CachDangNhap | null {
  return locDangNhap(chonDangNhap(layPluginDangBat()), serverKhacOrigin())
}

// Tên này dành cho người nhận link trên /p/ web, nên không lọc theo origin của app.
export function layTenDangNhap(): string | undefined {
  return chonDangNhap(layPluginDangBat())?.ten
}

export function layHieuUngApp(): ComponentType[] {
  return layPluginDangBat().flatMap((p) => (p.hieuUngApp ? [p.hieuUngApp] : []))
}
