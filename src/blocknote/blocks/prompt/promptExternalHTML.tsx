import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptBlockConfig } from '../../schema'
import { CodeFence } from '../../codeFenceExternalHTML'

/** Exports as its fence so the agent API and the importer see the JSON, not the card. */
export function PromptExternalHTML({ block }: ReactCustomBlockRenderProps<PromptBlockConfig>) {
  return <CodeFence language="prompt" source={block.props.source} />
}
