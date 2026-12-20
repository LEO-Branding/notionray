import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { PromptLuoiConfig } from '../../schema'
import { CodeFence } from '../../codeFenceExternalHTML'

/** Exports as its fence, like the card: the importer appends the grid block
 *  to a page as markdown (`--gop` của script nhập prompt). */
export function PromptLuoiExternalHTML({ block }: ReactCustomBlockRenderProps<PromptLuoiConfig>) {
  return <CodeFence language="promptluoi" source={block.props.source} />
}
