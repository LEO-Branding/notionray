import type { MermaidConfig } from 'mermaid'

/**
 * Khai TƯỜNG MINH thay vì dựa default của mermaid: SVG được render qua
 * `dangerouslySetInnerHTML`, và chính `securityLevel: 'strict'` là thứ khiến
 * mermaid chạy DOMPurify trước khi trả SVG. Default của thư viện đúng là
 * 'strict' hôm nay, nhưng dependency dùng caret (`^11.x`) nên một lần
 * `npm update` đổi default sẽ đi vào im lặng — ghim ở đây + test để lộ ngay.
 */
export const MERMAID_INIT_OPTIONS = {
  startOnLoad: false,
  securityLevel: 'strict',
} as const satisfies MermaidConfig
