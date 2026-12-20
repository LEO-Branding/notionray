// Ctrl+V of an image into a prompt card. Pure: takes the DataTransfer, gives
// back the file to upload — the upload itself belongs to the component that
// holds `uploadFile` (see promptContext.ts).

/**
 * The image of a screenshot paste, or null when the paste is really text.
 *
 * WHY the text check: copying a table cell, a browser selection or a Figma
 * frame puts BOTH `text/plain` and an image preview on the clipboard. In a
 * prompt card the text is what the person meant to paste (a prompt), so an
 * image only wins when there is no meaningful text beside it. A `data:` URL
 * does not count as text: that is the screenshot itself, spelled out.
 */
export function anhTuClipboard(data: DataTransfer | null): File | null {
  if (data === null) return null
  const text = data.getData('text/plain').trim()
  if (text !== '' && !text.startsWith('data:')) return null
  for (const item of data.items) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue
    // `getAsFile` returns null for an item already consumed or dropped by the
    // browser; keep looking instead of reporting "pasted nothing".
    const file = item.getAsFile()
    if (file !== null) return file
  }
  return null
}
