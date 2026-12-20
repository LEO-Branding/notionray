import { fireEvent, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSearchShortcut } from './useSearchShortcut'

describe('useSearchShortcut', () => {
  it('Ctrl+K gọi onToggle và chặn default', () => {
    const onToggle = vi.fn()
    renderHook(() => useSearchShortcut(onToggle))
    const prevented = !fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(prevented).toBe(true)
  })
  it('Cmd+K (metaKey) cũng chạy; phím k trần thì KHÔNG', () => {
    const onToggle = vi.fn()
    renderHook(() => useSearchShortcut(onToggle))
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    fireEvent.keyDown(window, { key: 'k' })
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
  it('a hand-built aria-modal dialog is open: Ctrl+K is swallowed but does not open search', () => {
    const onToggle = vi.fn()
    const modal = document.createElement('div')
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    document.body.appendChild(modal)
    renderHook(() => useSearchShortcut(onToggle))
    const prevented = !fireEvent.keyDown(modal, { key: 'k', ctrlKey: true })
    expect(onToggle).not.toHaveBeenCalled()
    expect(prevented).toBe(true)
    document.body.removeChild(modal)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
  it('batTat = false: không nghe, Ctrl+K về hành vi gốc (không chặn default)', () => {
    const onToggle = vi.fn()
    renderHook(() => useSearchShortcut(onToggle, false))
    const prevented = !fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(onToggle).not.toHaveBeenCalled()
    expect(prevented).toBe(false)
  })
  it('unmount gỡ listener', () => {
    const onToggle = vi.fn()
    const { unmount } = renderHook(() => useSearchShortcut(onToggle))
    unmount()
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(onToggle).not.toHaveBeenCalled()
  })
  it('chặn hẳn (stopPropagation) — không lọt xuống handler bubble-phase trong cây editor, ví dụ CreateLinkButton của BlockNote cũng nghe Ctrl+K', () => {
    const onToggle = vi.fn()
    const editorHandler = vi.fn()
    // Mô phỏng handler Ctrl+K của BlockNote: gắn bubble-phase (mặc định) trên
    // một phần tử DOM con của editor, giống hệt cách CreateLinkButton gắn lên
    // editorDOMElement.
    const editorDiv = document.createElement('div')
    document.body.appendChild(editorDiv)
    editorDiv.addEventListener('keydown', editorHandler)
    renderHook(() => useSearchShortcut(onToggle))
    fireEvent.keyDown(editorDiv, { key: 'k', ctrlKey: true })
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(editorHandler).not.toHaveBeenCalled()
    document.body.removeChild(editorDiv)
  })
})
