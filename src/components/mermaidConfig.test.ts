import { describe, expect, it } from 'vitest'
import { MERMAID_INIT_OPTIONS } from './mermaidConfig'

describe('cấu hình mermaid', () => {
  it('ghim securityLevel strict — sanitize SVG không được phụ thuộc default của thư viện', () => {
    expect(MERMAID_INIT_OPTIONS.securityLevel).toBe('strict')
    expect(MERMAID_INIT_OPTIONS.startOnLoad).toBe(false)
  })
})
