import { describe, expect, it } from 'vitest'
import { parseChartSpec } from '../utils/parseChartSpec'
import { CHART_PLACEHOLDER_EXAMPLE } from './chartPlaceholder'

describe('ví dụ placeholder của block chart', () => {
  it('phải parse được bằng chính parseChartSpec — người dùng copy ví dụ là chạy', () => {
    const result = parseChartSpec(CHART_PLACEHOLDER_EXAMPLE)
    expect(result).toEqual({
      ok: true,
      spec: { type: 'bar', labels: ['A', 'B'], datasets: [{ label: 'x', data: [1, 2] }] },
    })
  })
})
