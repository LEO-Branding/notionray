import { describe, expect, it } from 'vitest'
import readme from '../README.md?raw'
import usage from '../docs/usage.md?raw'
import { parseChartSpec } from './utils/parseChartSpec'

/** Returns the body of the `## <heading>` section, up to the next `## ` heading. */
function section(md: string, heading: string): string {
  const m = md.match(new RegExp(`^## ${heading}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))
  return m ? m[1] : ''
}

describe('README.md', () => {
  it('has a Quick start section with npm ci', () => {
    expect(readme).toMatch(/^## Quick start\s*$/m)
    expect(section(readme, 'Quick start')).toMatch(/npm ci/)
  })

  it('has a Development section with the dev, build, test and lint commands', () => {
    expect(readme).toMatch(/^## Development\s*$/m)
    const dev = section(readme, 'Development')
    expect(dev).toMatch(/npm run dev/)
    expect(dev).toMatch(/npm run build/)
    expect(dev).toMatch(/npm test/)
    expect(dev).toMatch(/npm run lint/)
  })

  it('describes the current editor core: BlockNote, not react-markdown', () => {
    expect(readme).toContain('BlockNote')
    // The editor renders through BlockNote; listing react-markdown would advertise a dependency the app does not have.
    expect(readme).not.toContain('react-markdown')
  })
})

describe('docs/usage.md', () => {
  it('has at least one ```chart example and every one parses with parseChartSpec', () => {
    // A guide with wrong syntax is a bug that already happened (in a UI placeholder), so the
    // examples go through the real validator.
    const fences = [...usage.matchAll(/```chart\r?\n([\s\S]*?)\r?\n```/g)]
    expect(fences.length).toBeGreaterThan(0)
    for (const f of fences) expect(parseChartSpec(f[1]).ok).toBe(true)
  })

  it('shows a ```mermaid fence for diagrams', () => {
    expect(usage).toMatch(/```mermaid/)
  })
})
