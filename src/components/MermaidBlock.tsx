import { useEffect, useId, useState } from 'react'
import mermaid from 'mermaid'
import { t } from '../i18n/dich'
import { MERMAID_INIT_OPTIONS } from './mermaidConfig'
import { BlockSkeleton } from './Skeleton'
import { useResolvedThemeOrNull } from '../theme/ThemeProvider'

mermaid.initialize(MERMAID_INIT_OPTIONS)

interface MermaidBlockProps {
  code: string
}

type RenderState =
  | { status: 'loading' }
  | { status: 'success'; svg: string }
  | { status: 'error'; message: string }

function MermaidBlock({ code }: MermaidBlockProps) {
  const rawId = useId()
  const id = `mermaid-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`
  const [state, setState] = useState<RenderState>({ status: 'loading' })
  const resolvedTheme = useResolvedThemeOrNull()

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })

    // Theme là cấu hình TOÀN CỤC của mermaid và được "đóng đinh" vào SVG lúc render,
    // nên phải initialize lại rồi render lại khi theme app đổi. Giữ nguyên
    // MERMAID_INIT_OPTIONS (securityLevel 'strict') — chỉ thêm theme.
    mermaid.initialize({ ...MERMAID_INIT_OPTIONS, theme: resolvedTheme === 'dark' ? 'dark' : 'default' })
    mermaid
      .render(id, code)
      .then(({ svg }) => {
        if (!cancelled) setState({ status: 'success', svg })
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : t('editor.chrome.mermaidKhongHopLe')
          setState({ status: 'error', message })
        }
      })

    return () => {
      cancelled = true
    }
  }, [id, code, resolvedTheme])

  return (
    <div data-testid="mermaid-block">
      {state.status === 'success' && (
        <div data-testid="mermaid-diagram" dangerouslySetInnerHTML={{ __html: state.svg }} />
      )}
      {state.status === 'error' && <div data-testid="mermaid-error">{state.message}</div>}
      {state.status === 'loading' && <BlockSkeleton />}
    </div>
  )
}

export default MermaidBlock
