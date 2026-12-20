import { createDb } from '../db.js'
import { taoKeyDauTien } from '../taoKeyDauTien.js'
import { chayTaoKey } from './chayTaoKey.js'

process.exitCode = await chayTaoKey(process.argv.slice(2), process.env, {
  taoDb: createDb,
  taoKey: taoKeyDauTien,
  ghiKey: (s) => process.stdout.write(s),
  ghiLoi: (s) => console.error(s),
})
