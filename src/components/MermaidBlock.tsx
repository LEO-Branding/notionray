import { useEffect, useId, useState } from 'react'
import mermaid from 'mermaid'
import { t } from '../i18n/dich'
import { MERMAID_INIT_OPTIONS } from './mermaidConfig'
import { BlockSkeleton } from './Skeleton'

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

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })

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
  }, [id, code])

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
