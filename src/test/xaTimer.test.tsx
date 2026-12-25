import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SearchModal from '../components/SearchModal'
import { xaTimerConLai } from './xaTimer'

afterEach(() => {
  vi.useRealTimers()
})

describe('xaTimerConLai', () => {
  it('waits for the timer Radix FocusScope schedules when a dialog unmounts', async () => {
    render(<SearchModal open={true} pages={[]} getPageText={async () => ''} onSelectPage={() => {}} onClose={() => {}} />)
    const onUnmountFocus = vi.fn()
    screen.getByRole('dialog').addEventListener('focusScope.autoFocusOnUnmount', onUnmountFocus)

    cleanup()
    expect(onUnmountFocus).not.toHaveBeenCalled()

    await xaTimerConLai()
    expect(onUnmountFocus).toHaveBeenCalledTimes(1)
  })

  it('still resolves when a file leaves fake timers on', async () => {
    vi.useFakeTimers()
    await expect(xaTimerConLai()).resolves.toBeUndefined()
  })
})
