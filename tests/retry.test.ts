import { expect, it } from 'vitest';
import { retryAfterSeconds } from '../lib/retry';
it('rounds up provider delays and supports HTTP dates without retrying early', () => {
  expect(retryAfterSeconds('7.2')).toBe(8);
  expect(retryAfterSeconds('Fri, 11 Dec 2026 10:00:10 GMT', Date.parse('2026-12-11T10:00:00Z'))).toBe(10);
  expect(retryAfterSeconds(null)).toBe(60);
  expect(retryAfterSeconds('invalid')).toBe(60);
});
