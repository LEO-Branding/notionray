import type { CachDangNhap, ClientPluginCongKhai } from './kieu'
import { chonDangNhap, chonPluginBat } from './chonPluginBat'
import { docIdBat } from './docIdBat'

const modules = import.meta.glob<{ plugin?: ClientPluginCongKhai }>('./*/public.ts', { eager: true })

// Chỉ chunk lazy của trang công khai được import file này: entry /p/ không được kéo registry vào.
export function layDangNhapCongKhai(): CachDangNhap | null {
  return chonDangNhap(chonPluginBat(modules, docIdBat()))
}
