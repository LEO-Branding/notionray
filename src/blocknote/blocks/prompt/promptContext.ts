/**
 * Module bridge between `Editor.tsx` and the `prompt` block's render — same
 * shape as `youtubeContext.ts` and for the SAME reason: BlockNote calls a
 * custom block's `render` itself, not the app's own React tree, so
 * `Editor.tsx` has no prop path down into it.
 *
 * WHY NOT a static import of `files/fileUpload.ts` inside `PromptBlockUI.tsx`
 * (the lazy chunk): that module imports `sync/syncStore.ts` (API key lookup),
 * a directory forbidden on the public-page bundle graph
 * (`publicBundleIsolation.test.ts`) — and `PromptBlock.tsx` (the eager
 * wrapper referenced from `schema.ts`) sits on that graph too, so anything it
 * or its lazy child imports does. `Editor.tsx` already receives the real
 * upload function as an injected `uploadFile` prop (from `Main.tsx`), so no
 * new static import is needed anywhere — just forwarding through this
 * singleton, the same way `setYoutubeContext` forwards `guiTask`.
 */
export type PromptUploadFile = (file: File) => Promise<string>

let hienTai: PromptUploadFile | null = null

const nguoiNghe = new Set<() => void>()

export function setPromptUploadFile(fn: PromptUploadFile | null): void {
  if (fn === hienTai) return
  hienTai = fn
  for (const l of [...nguoiNghe]) l()
}

export function getPromptUploadFile(): PromptUploadFile | null {
  return hienTai
}

/** Register a change listener; returns the unsubscribe function. For `useSyncExternalStore`. */
export function onPromptUploadFileDoi(fn: () => void): () => void {
  nguoiNghe.add(fn)
  return () => {
    nguoiNghe.delete(fn)
  }
}
