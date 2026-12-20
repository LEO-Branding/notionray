import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  banKinhNode,
  CO_CHU_NHAN,
  KHOANG_CACH_NHAN,
  NGUONG_VE_NHAN,
  NODE_REL_SIZE,
  PADDING_FIT,
  PADDING_FIT_TOI_THIEU,
  TRAN_BAN_KINH_PX,
  TRAN_ZOOM,
  ZOOM_NGUNG_PHONG_NODE,
} from './hinhHocDoThi'

describe('hình học đồ thị', () => {
  it('PADDING_FIT bù đủ phần NHÃN nằm ngoài bbox ở mức zoom trần', () => {
    // Chỉ phần nhãn: bán kính node đã nằm trong bbox của thư viện (xem ca dưới).
    expect(PADDING_FIT).toBeGreaterThanOrEqual(KHOANG_CACH_NHAN * TRAN_ZOOM + CO_CHU_NHAN)
    expect(PADDING_FIT).toBeGreaterThanOrEqual(PADDING_FIT_TOI_THIEU)
  })

  it('KHÔNG cộng bán kính node vào padding — getGraphBbox của thư viện đã gộp sẵn', () => {
    // WHY: adding radii counts them twice, so the padding would grow with the highest
    // degree and shrink the graph on the densest stores. This reads the library source
    // so an upgrade that changes the bbox maths fails here instead of in a comment.
    const nguon = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'node_modules', 'force-graph', 'dist', 'force-graph.mjs'),
      'utf8',
    )
    expect(nguon).toContain('return node.x - node.r;')
    expect(nguon).toContain('return node.x + node.r;')
    // Padding lớn nhất có thể (kho bậc bao nhiêu cũng vậy) vẫn là hằng số nhỏ:
    // không có đường nào để nó lớn theo dữ liệu và nuốt mất vùng vẽ.
    expect(PADDING_FIT).toBeLessThanOrEqual(PADDING_FIT_TOI_THIEU + CO_CHU_NHAN)
  })

  it('trần zoom phải trên ngưỡng vẽ nhãn, nếu không kho nhỏ phóng hết cỡ vẫn không có tên trang', () => {
    // Ràng buộc THẬT giữa hai hằng: dưới NGUONG_VE_NHAN thì veNhan không vẽ gì.
    expect(TRAN_ZOOM).toBeGreaterThan(NGUONG_VE_NHAN)
  })

  it('trần zoom hiện tại đủ nhỏ để nhãn nằm gọn trong sàn padding', () => {
    // KIM CHỈ, không phải bất biến: `PADDING_FIT = max(24, công thức)` nên
    // "công thức <= PADDING_FIT" luôn đúng — viết thế là tautology. Cái đáng
    // khoá là giá trị TRAN_ZOOM: nâng trần lên 8 làm nhu cầu thành 28 > 24,
    // padding phải nới ra, và đó là lúc cần đo lại trên trình duyệt chứ không
    // phải tin công thức. Ca này đỏ đúng lúc đó.
    expect(KHOANG_CACH_NHAN * TRAN_ZOOM + CO_CHU_NHAN).toBeLessThanOrEqual(PADDING_FIT_TOI_THIEU)
    expect(PADDING_FIT).toBe(PADDING_FIT_TOI_THIEU)
  })
})

describe('bán kính node', () => {
  it('dưới trần giữ quy tắc NODE_REL_SIZE * sqrt(1 + bac)', () => {
    expect(banKinhNode(3, 1)).toBe(NODE_REL_SIZE * 2)
    expect(banKinhNode(30, 0.5)).toBe(NODE_REL_SIZE * Math.sqrt(31))
  })

  it('trên ZOOM_NGUNG_PHONG_NODE, node không to thêm trên màn hình', () => {
    const manHinh = (bac: number, z: number) => banKinhNode(bac, z) * z
    expect(manHinh(6, TRAN_ZOOM)).toBeCloseTo(manHinh(6, ZOOM_NGUNG_PHONG_NODE))
    expect(manHinh(6, ZOOM_NGUNG_PHONG_NODE)).toBeCloseTo(NODE_REL_SIZE * Math.sqrt(7) * ZOOM_NGUNG_PHONG_NODE)
  })

  it('hub bậc rất cao bị chặn ở TRAN_BAN_KINH_PX trên màn hình', () => {
    expect(banKinhNode(200, TRAN_ZOOM) * TRAN_ZOOM).toBeCloseTo(TRAN_BAN_KINH_PX)
  })

  it('ở trần zoom hub vẫn to hơn rõ so với lá', () => {
    expect(banKinhNode(30, TRAN_ZOOM) / banKinhNode(1, TRAN_ZOOM)).toBeGreaterThanOrEqual(1.5)
  })
})
