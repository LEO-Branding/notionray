import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { setGiaiUrlTep } from '../../../lib/giaiUrlTep'
import { AnhPrompt } from './AnhPrompt'

describe('AnhPrompt: src qua bộ giải URL file', () => {
  afterEach(() => setGiaiUrlTep((u) => u))

  it('mặc định giữ nguyên đường tương đối', () => {
    render(<AnhPrompt anh="/api/files/a" anhMo="" alt="x" />)
    expect(screen.getByTestId('prompt-anh')).toHaveAttribute('src', '/api/files/a')
  })

  it('có bộ giải (server khác origin) thì ảnh thật và ảnh mờ đều dùng URL đã giải', () => {
    setGiaiUrlTep((u) => (u.startsWith('/api/files/') ? 'https://api.example.com' + u : u))
    const { container } = render(<AnhPrompt anh="/api/files/a" anhMo="/api/files/b" alt="x" />)
    expect(screen.getByTestId('prompt-anh')).toHaveAttribute('src', 'https://api.example.com/api/files/a')
    expect(container.querySelector('.prompt-anh-mo')).toHaveAttribute('src', 'https://api.example.com/api/files/b')
  })
})
