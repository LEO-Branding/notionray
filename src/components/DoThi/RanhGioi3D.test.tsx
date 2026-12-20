import { StrictMode } from 'react'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppStoreProvider, useAppState } from '../../store/AppStoreProvider'
import RanhGioi3D from './RanhGioi3D'

function Toast() {
  return <ul>{useAppState().toasts.map((t) => <li key={t.id}>{t.message}</li>)}</ul>
}
function Hong(): never {
  throw new Error('mô phỏng renderer 3D hỏng')
}
function dung(veHai2D: () => void, strict: boolean) {
  const cay = (
    <AppStoreProvider>
      <RanhGioi3D veHai2D={veHai2D}>
        <Hong />
      </RanhGioi3D>
      <Toast />
    </AppStoreProvider>
  )
  return render(strict ? <StrictMode>{cay}</StrictMode> : cay)
}

afterEach(() => vi.restoreAllMocks())

describe('RanhGioi3D', () => {
  it.each([false, true])('con ném lúc render → một toast, một veHai2D, log [RanhGioi3D] (StrictMode %s)', (strict) => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    const veHai2D = vi.fn()
    const { container } = dung(veHai2D, strict)
    expect(veHai2D).toHaveBeenCalledTimes(1)
    const toast = container.querySelectorAll('li')
    expect(toast).toHaveLength(1)
    expect(toast[0]).toHaveTextContent('Không tải được chế độ 3D, đã quay về 2D')
    expect(loi.mock.calls.some((c) => typeof c[0] === 'string' && c[0].includes('[RanhGioi3D]'))).toBe(true)
  })
})
