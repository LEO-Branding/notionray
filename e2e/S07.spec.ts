import { test, expect } from '@playwright/test'

test('S07 Rate limit 429 trên đường vô danh sau 300 request/phút', async ({ request, baseURL }) => {
  // 650 requests at up to ~200 ms each (slow end measured) ≈ 130 s — budget past
  // that with margin so the loop can finish on the assertion, not on Playwright's
  // own test timeout.
  test.setTimeout(180_000)
  // Fixed 60 s window opened by this IP's FIRST request (server/src/rateLimit.ts,
  // cap wired at server/src/app.ts:95). A loop of exactly ~300-320 sequential HTTP
  // round trips can straddle a window reset if it runs slowly (project `l4` takes
  // ~45-65 s), landing under the cap on both sides of the reset. Loop well past the
  // cap (650) and stop at the first 429 instead of asserting a fixed request count.
  let co429 = false
  for (let i = 0; i < 650; i += 1) {
    const r = await request.get(`${baseURL}/api/public/doc/khong-ton-tai-${i}`)
    // A limiter that always answers 429 must not pass: the first request is under the cap.
    if (i === 0) expect(r.status()).toBe(404)
    if (r.status() === 429) { co429 = true; break }
  }
  expect(co429).toBe(true)
  const lai = await request.get(`${baseURL}/api/public/doc/khong-ton-tai-lai`)
  expect(lai.status()).toBe(429)
})
