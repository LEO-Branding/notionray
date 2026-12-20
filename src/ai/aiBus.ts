// src/ai/aiBus.ts
//
// Cầu nối một-nhiều giữa nơi PHÁT lệnh mở card AI (slash menu, phím tắt,
// gõ space) và Editor — nơi duy nhất biết cách dựng ngữ cảnh cho card (vị
// trí, vùng chọn, mất-mát...). Pattern module-lẻ giống `blockVuaChen.ts`:
// state sống ở module scope, không qua React context.
export type CheDoAi = 'sinh' | 'sua' | 'nen'

const nguoiNghe = new Set<(cheDo: CheDoAi) => void>()

export function moAi(cheDo: CheDoAi): void {
  for (const fn of nguoiNghe) fn(cheDo)
}

export function onMoAi(fn: (cheDo: CheDoAi) => void): () => void {
  nguoiNghe.add(fn)
  return () => nguoiNghe.delete(fn)
}
