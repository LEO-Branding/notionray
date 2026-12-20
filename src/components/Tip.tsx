import type { ReactNode } from 'react'
import * as Tooltip from '@radix-ui/react-tooltip'

interface TipProps {
  /** Nhãn hiển thị — trigger vẫn phải tự có aria-label/text riêng cho screen reader. */
  label: string
  /** Phím tắt hiện trong <kbd>, vd "Ctrl+K". */
  shortcut?: string
  /** ĐÚNG MỘT phần tử nhận được ref (button, span…) — Radix asChild. */
  children: ReactNode
}

/**
 * Tooltip dùng chung — CHỈ bọc icon-only button (nút có chữ hiển thị thì
 * không cần tooltip). Delay 400ms khai một lần ở Provider
 * trong App.tsx. DÙNG Portal (khác Dialog/Popover): anchor nằm trong sidebar
 * overflow-y:auto, render tại chỗ sẽ bị clip ở mép — theme sống ở
 * :root[data-theme] nên portal ra body vẫn ăn theme.
 */
export default function Tip({ label, shortcut, children }: TipProps) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" sideOffset={6}>
          {label}
          {shortcut !== undefined && <kbd className="tooltip-kbd">{shortcut}</kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
