import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import GocApp from './GocApp'

vi.mock('./App.tsx', () => ({ default: () => <div data-testid="app-gia" /> }))

afterEach(() => vi.restoreAllMocks())

describe('GocApp', () => {
  it('catalog nạp hỏng → màn ErrorBoundary, không render App', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<GocApp loi={new Error('Missing catalog vi/chung')} />)
    expect(screen.getByTestId('error-boundary-fallback')).toBeInTheDocument()
    expect(screen.queryByTestId('app-gia')).toBeNull()
  })

  it('nạp xong → render App', () => {
    render(<GocApp loi={null} />)
    expect(screen.getByTestId('app-gia')).toBeInTheDocument()
    expect(screen.queryByTestId('error-boundary-fallback')).toBeNull()
  })
})
