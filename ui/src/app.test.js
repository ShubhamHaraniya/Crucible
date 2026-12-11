/* Frontend checks that need no browser: `npm test`. The flows themselves (run, submit, visualize, sign-in) are
   covered by the backend tests, which drive the same harness the Pyodide worker runs. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calc, isSteps, looseJson } from './ui'

const file = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

describe('content security policy', () => {
  it('allows exactly the inline theme script in index.html (edit one, update the hash in vercel.json)', () => {
    const script = file('../index.html').match(/<script>([\s\S]*?)<\/script>/)[1]
    const hash = `'sha256-${createHash('sha256').update(script).digest('base64')}'`
    const csp = JSON.parse(file('../vercel.json')).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value
    expect(csp).toContain(hash)
    expect(csp).toContain("connect-src 'self'")
  })
})

describe('step pictures in chat replies', () => {
  it('reads the loose JSON models write', () => {
    expect(looseJson('{"area": 1*8, "list": [1, 2,],}')).toEqual({ area: 8, list: [1, 2] })
  })
  it('works out arithmetic without eval (the security policy forbids eval)', () => {
    expect(calc('7*7')).toBe(49)
    expect(calc('(3 + 4) * 2 - 10 / 4')).toBe(11.5)
    expect(calc('-2 * -(1 + 1)')).toBe(4)
    expect(calc('10 % 4')).toBe(2)
    expect(calc('2 * alert(1)')).toBeNaN()
    expect(calc('(1 + 2')).toBeNaN()
  })
  it('knows a steps block from other JSON', () => {
    expect(isSteps({ array: [1, 2], steps: [{ note: 'x' }] })).toBe(true)
    expect(isSteps({ name: 'x' })).toBeFalsy()
  })
})
