import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/analyze', () => ({ analyzeRequest: vi.fn() }));
import { POST } from '../app/api/analyze/route';
import { analyzeRequest } from '../lib/analyze';
const req = (request: string) => new Request('http://localhost/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request }) });
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
beforeEach(() => { vi.stubEnv('GROQ_API_KEY', 'test-only'); vi.stubEnv('GROQ_MODEL', 'openai/gpt-oss-20b'); vi.stubEnv('OPENAI_API_KEY', ''); });
describe('API boundary', () => {
  it('rejects empty and oversized requests before calling provider', async () => {
    expect((await POST(req('   '))).status).toBe(400);
    expect((await POST(req('a'.repeat(12001)))).status).toBe(400);
    expect(analyzeRequest).not.toHaveBeenCalled();
  });
  it('returns explicit missing-key error with no simulated analysis', async () => {
    vi.stubEnv('GROQ_API_KEY', ''); const response = await POST(req('Build a website.'));
    expect(response.status).toBe(503); expect((await response.json()).error).toContain('GROQ_API_KEY');
    expect(analyzeRequest).not.toHaveBeenCalled(); expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  it('does not leak provider payloads in an error', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only'); vi.mocked(analyzeRequest).mockRejectedValue(new Error('private client text secret-key'));
    const response = await POST(req('Private client text'));
    expect(response.status).toBe(502); expect(JSON.stringify(await response.json())).not.toContain('private');
  });
  it.each(['insufficient_quota', 'credit_balance_exhausted'])('reports provider quota exhaustion (%s) without leaking the SDK error', async code => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only');
    vi.mocked(analyzeRequest).mockRejectedValue(Object.assign(new Error('private client text secret-key'), { status: 429, code, type: 'insufficient_quota' }));
    const response = await POST(req('Private client text'));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe('MODEL_QUOTA_EXHAUSTED');
    expect(body.error).toContain('no available API credit or quota');
    expect(body.error).not.toContain('secret-key'); expect(body.error).not.toContain('private');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  it.each([401, 403])('reports provider access failure (%i) safely', async status => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only');
    vi.mocked(analyzeRequest).mockRejectedValue(Object.assign(new Error('secret-key private request'), { status }));
    const response = await POST(req('Private client text'));
    expect(response.status).toBe(503);
    const body = await response.json(); expect(body.code).toBe('MODEL_ACCESS_DENIED'); expect(body.error).not.toContain('secret-key');
  });
  it('distinguishes temporary rate limits from exhausted quota', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only');
    vi.mocked(analyzeRequest).mockRejectedValue(Object.assign(new Error('secret-key private request'), { status: 429, code: 'rate_limit_exceeded', headers: new Headers({ 'retry-after': '2.7' }) }));
    const response = await POST(req('Private client text'));
    expect(response.status).toBe(429); expect(response.headers.get('Retry-After')).toBe('3');
    const body = await response.json(); expect(body.code).toBe('MODEL_RATE_LIMITED'); expect(body.retryAfterSeconds).toBe(3);
  });
  it('rejects malformed JSON', async () => {
    const response = await POST(new Request('http://localhost/api/analyze', { method: 'POST', body: '{' }));
    expect(response.status).toBe(400);
  });
});
