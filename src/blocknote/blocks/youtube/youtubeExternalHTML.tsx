import type { ReactCustomBlockRenderProps } from '@blocknote/react'
import type { DubtrackBlockConfig, YoutubeBlockConfig } from '../../schema'
import { CodeFence } from '../../codeFenceExternalHTML'

/** Both blocks export as their fence so the worker can find them in agent markdown. */
export function YoutubeExternalHTML({ block }: ReactCustomBlockRenderProps<YoutubeBlockConfig>) {
  return <CodeFence language="youtube" source={block.props.source} />
}
export function DubtrackExternalHTML({ block }: ReactCustomBlockRenderProps<DubtrackBlockConfig>) {
  return <CodeFence language="dubtrack" source={block.props.source} />
}
