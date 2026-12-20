import type { PartialBlock } from '../blocknote/schema'

/** Template "Learn — video YouTube". The subtitle table and
 *  the dubtrack are appended later by the worker, so the page starts with just the player. */
export function buildLearn(): PartialBlock[] {
  return [{ type: 'youtube', props: { source: '' } }]
}
