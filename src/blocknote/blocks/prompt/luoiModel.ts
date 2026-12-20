// Data of the `promptluoi` block (the tab strip + grid over the prompt cards
// of the page). Same contract as promptModel.ts: pure, stable key order, a
// tolerant reader that reports whether the fence parsed at all.

export interface LuoiModel {
  /** Heading shown left of the tabs; '' → the default label. */
  tieuDe: string
}

function rong(): LuoiModel {
  return { tieuDe: '' }
}

/**
 * `hopLe` is false for `''` (a block just inserted from the slash menu) and
 * for anything that is not a JSON object — the block must not serialise over
 * text it could not read, exactly like the prompt card.
 */
export function docLuoi(source: string): { model: LuoiModel; hopLe: boolean } {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return { model: rong(), hopLe: false }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { model: rong(), hopLe: false }
  const r = raw as Record<string, unknown>
  return { model: { tieuDe: typeof r.tieuDe === 'string' ? r.tieuDe : '' }, hopLe: true }
}

export function ghiLuoi(m: LuoiModel): string {
  return JSON.stringify({ tieuDe: m.tieuDe })
}

/** Tab key meaning "every card". Empty on purpose: `nhomCua` never returns
 *  '' (a blank tag falls into "Khác"), so no tag can collide with it. */
export const TAT_CA = ''

export const TIEN_TO_KHOA_TAB = 'kho-prompt.tab.'

/**
 * The selected tab is per viewer, per grid block — NOT document data: writing
 * it to `props.source` would sync one person's tab switch to every machine
 * that has the page open. Keyed by block id so two grids on one page remember
 * their own tab.
 */
export function docTab(storage: Pick<Storage, 'getItem'>, blockId: string): string {
  try {
    return storage.getItem(TIEN_TO_KHOA_TAB + blockId) ?? TAT_CA
  } catch {
    return TAT_CA
  }
}

export function ghiTab(storage: Pick<Storage, 'setItem'>, blockId: string, tab: string): void {
  try {
    storage.setItem(TIEN_TO_KHOA_TAB + blockId, tab)
  } catch {
    // Storage disabled: forgetting the tab is the acceptable outcome.
  }
}
