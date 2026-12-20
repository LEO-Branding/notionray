import { describe, expect, it } from 'vitest'
import { WebGPURenderer } from './stubWebGPU'

describe('stubWebGPU', () => {
  it('constructing the stub renderer throws a "stubbed" error', () => {
    expect(() => new WebGPURenderer()).toThrow(/stubbed/)
  })
})
