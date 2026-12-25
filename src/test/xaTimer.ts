// Captured at load: a test file may leave fake timers on, and a fake timer would never fire here.
const henGioThat = globalThis.setTimeout

/**
 * Waits until every zero-delay timer scheduled so far has run.
 *
 * Radix FocusScope defers its unmount event with `setTimeout(0)` and builds the `CustomEvent`
 * inside that callback. If vitest tears jsdom down first, the global is Node's class again and
 * jsdom rejects it ("parameter 1 is not of type 'Event'"): an unhandled error that fails a run
 * in which every test passed. Timers with the same delay fire in order, so one more is enough.
 */
export function xaTimerConLai(): Promise<void> {
  return new Promise((resolve) => {
    henGioThat(resolve, 0)
  })
}
