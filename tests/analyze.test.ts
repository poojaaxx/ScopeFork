import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { workshopPreview, workshopRequest } from '../lib/sample';
const { parse, clientOptions } = vi.hoisted(() => ({ parse: vi.fn(), clientOptions: vi.fn() }));
vi.mock('openai', () => ({ default: class { constructor(options: unknown) { clientOptions(options); } chat = { completions: { create: parse } }; } }));
import { analyzeRequest } from '../lib/analyze';

function response<T>(data: T) { const payload = typeof data === 'object' && data !== null && 'findings' in data ? { languageFlags: [], ...data } : typeof data === 'object' && data !== null && 'decision' in data ? { knownRules: [], openAspect: 'none', ...data } : data; return { id: 'test-only-response', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(payload) } }] }; }
function auditData(n: number) { return { checks: Array.from({ length: n }, (_, index) => ({ index, disposition: 'supported', reason: 'Supported by request.', questionAlreadySettled: false, settledAnswerQuote: null as string | null, findingAlreadySettled: false, findingAnswerQuote: null as string | null, replacementQuestion: null as unknown })) }; }
function audit(n: number) { return response(auditData(n)); }
beforeEach(() => { parse.mockReset(); clientOptions.mockReset(); vi.stubEnv('GROQ_API_KEY', 'test-only-groq'); vi.stubEnv('GROQ_MODEL', 'openai/gpt-oss-20b'); vi.stubEnv('OPENAI_API_KEY', ''); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
describe('server analysis with mocked provider responses (not live analysis)', () => {
  it('retains workshop scope and deferral through both validation passes', async () => {
    const sample = workshopPreview();
    parse.mockResolvedValueOnce(response({ title: sample.title, findings: sample.findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(audit(sample.findings.length));
    const brief = await analyzeRequest(workshopRequest);
    expect(brief.findings.filter(i => i.category === 'confirmed')).toHaveLength(3);
    expect(brief.findings.filter(i => i.question?.kind === 'scenario')).toHaveLength(1);
    expect(brief.findings.find(i => i.category === 'deferred')!.text).toContain('payments');
    expect(clientOptions).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'test-only-groq', baseURL: 'https://api.groq.com/openai/v1', maxRetries: 0, logLevel: 'off' }));
    expect(parse.mock.calls.every(([args]) => args.response_format.type === 'json_schema' && args.response_format.json_schema.strict === true)).toBe(true);
    expect(brief.provider).toBe('Groq');
  });
  it('drops allocation scenario when the audit finds it already settled', async () => {
    const sample = workshopPreview(); const a = auditData(sample.findings.length);
    a.checks[3].questionAlreadySettled = true;
    a.checks[3].settledAnswerQuote = 'Invite the first person and confirm their place only after they accept.';
    a.checks[3].findingAlreadySettled = true;
    a.checks[3].findingAnswerQuote = a.checks[3].settledAnswerQuote;
    parse.mockResolvedValueOnce(response({ title: sample.title, findings: sample.findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest(`${workshopRequest} Invite the first person and confirm their place only after they accept.`);
    expect(brief.findings.some(i => i.question?.kind === 'scenario')).toBe(false);
  });
  it('does not close an open question on an unsupported already-settled assertion', async () => {
    const sample = workshopPreview(); const a = auditData(sample.findings.length);
    a.checks[3].questionAlreadySettled = true;
    parse.mockResolvedValueOnce(response({ title: sample.title, findings: sample.findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest(workshopRequest);
    expect(brief.findings[3].question?.kind).toBe('scenario');
  });
  it('handles portfolio evidence, vague style and timing without invented counts', async () => {
    const source = 'Build a modern portfolio website quickly. I’ll supply the photos.';
    const finding = (text: string, category: string, quote: string) => ({ text, category, quote, reasoning: 'Based on the request.', question: null });
    parse.mockResolvedValueOnce(response({ title: 'Portfolio website', findings: [
      finding('Build a portfolio website.', 'confirmed', 'portfolio website'), finding('Client supplies the photos.', 'confirmed', 'I’ll supply the photos.'),
      finding('Clarify what modern means.', 'unclear', 'modern'), finding('Clarify how quickly the website is needed.', 'unclear', 'quickly'),
    ] })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(audit(4));
    const brief = await analyzeRequest(source);
    expect(brief.findings.filter(i => i.category === 'confirmed')).toHaveLength(2);
    expect(brief.findings.filter(i => i.category === 'unclear').map(i => i.quote)).toEqual(['modern', 'quickly']);
    expect(brief.findings.some(i => /\d/.test(i.text))).toBe(false);
  });
  it('removes a duplicate question answered by a confirmed fact elsewhere in the request', async () => {
    const sample = workshopPreview();
    const findings = [sample.findings[1], { ...sample.findings[3], text: 'When does the workshop fill up?', question: { kind: 'direct', scenario: 'When does the workshop fill up?', options: [] } }];
    const a = auditData(2);
    Object.assign(a.checks[1], { questionAlreadySettled: true, settledAnswerQuote: 'There are 20 places.', findingAlreadySettled: true, findingAnswerQuote: 'There are 20 places.' });
    parse.mockResolvedValueOnce(response({ title: 'Workshop', findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest(workshopRequest);
    expect(brief.findings).toHaveLength(1);
    expect(brief.findings[0].category).toBe('confirmed');
    expect(brief.findings[0].text).toContain('20');
  });
  it('repairs an answered question without dropping a different, still-open underlying decision', async () => {
    const sample = workshopPreview();
    const findings = [sample.findings[1], { ...sample.findings[3], question: { kind: 'direct', scenario: 'When does the workshop fill up?', options: [] } }];
    const a = auditData(2);
    Object.assign(a.checks[1], { questionAlreadySettled: true, settledAnswerQuote: 'There are 20 places.' });
    parse.mockResolvedValueOnce(response({ title: 'Workshop', findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest(workshopRequest);
    expect(brief.findings[1].question?.kind).toBe('direct');
    expect(brief.findings[1].question?.scenario).toContain('opened place');
    expect(brief.findings[1].question?.scenario).not.toContain('fill up');
  });
  it('keeps a valid scenario instead of overwriting its two practical outcomes with an unnecessary direct replacement', async () => {
    const sample = workshopPreview(); const findings = [sample.findings[1], sample.findings[3]]; const a = auditData(2);
    a.checks[1].replacementQuestion = { kind: 'direct', scenario: 'How should an opened place be offered?', options: [] };
    parse.mockResolvedValueOnce(response({ title: 'Workshop', findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest(workshopRequest);
    expect(brief.findings[1].question?.kind).toBe('scenario'); expect(brief.findings[1].question?.options).toHaveLength(2);
  });
  it('rejects incomplete audits and refuses malformed output', async () => {
    const sample = workshopPreview();
    parse.mockResolvedValueOnce(response({ title: sample.title, findings: sample.findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(audit(0));
    await expect(analyzeRequest(workshopRequest)).rejects.toThrow('INVALID_MODEL_OUTPUT');
    parse.mockResolvedValueOnce({ choices: [{ finish_reason: 'length', message: { content: '{}' } }] });
    await expect(analyzeRequest(workshopRequest)).rejects.toThrow('INVALID_MODEL_OUTPUT');
  });
  it('semantic audit demotes a valid quote that does not entail the claim', async () => {
    const a = auditData(1); a.checks[0].disposition = 'missing';
    parse.mockResolvedValueOnce(response({ title: 'Website', findings: [{ text: 'Build 12 pages by Friday.', category: 'confirmed', quote: 'website', reasoning: 'Candidate.', question: null }] })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest('Build a website.');
    expect(brief.findings[0].category).toBe('missing'); expect(brief.findings[0].quote).toBeNull();
  });
  it('uses JSON mode for models without strict schema support and still validates the response', async () => {
    vi.stubEnv('GROQ_MODEL', 'llama-3.3-70b-versatile');
    parse.mockResolvedValueOnce(response({ title: 'Invalid', findings: [{ category: 'confirmed' }] }));
    await expect(analyzeRequest('Build a website.')).rejects.toThrow();
    expect(parse.mock.calls[0][0].response_format).toEqual({ type: 'json_object' });
  });
  it('keeps a grounded unanswered decision actionable when audit classifies it as Missing', async () => {
    const source = 'Some requests need approval.';
    const item = { text: 'Which requests need approval?', category: 'unclear', quote: source, reasoning: 'The criterion is unstated.', question: { kind: 'direct', scenario: 'Which requests need approval?', options: [] } };
    const a = auditData(1); a.checks[0].disposition = 'missing';
    parse.mockResolvedValueOnce(response({ title: 'Requests', findings: [item] })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest(source);
    expect(brief.findings[0].verification).toBe('missing'); expect(brief.findings[0].question?.scenario).toBe(item.text);
  });
  it('does not treat an unsupported assumption as a grounded missing decision', async () => {
    const source = 'Some requests need approval.';
    const a = auditData(1); a.checks[0].disposition = 'unsupported';
    parse.mockResolvedValueOnce(response({ title: 'Requests', findings: [{ text: 'Use a 500-dollar approval threshold.', category: 'unclear', quote: source, reasoning: 'Candidate.', question: null }] })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(response(a));
    const brief = await analyzeRequest(source);
    expect(brief.findings[0].verification).toBe('unverified'); expect(brief.findings[0].question).toBeNull();
  });
  it('preserves separate model-provided vague-language flags even when the main goal is explicit', async () => {
    const source = 'Create a polished brochure site soon.';
    const flag = (quote: string) => ({ text: `Clarify the meaning of ${quote}.`, category: 'unclear', quote, reasoning: 'This qualifier is undefined.', question: { kind: 'direct', scenario: `What does ${quote} mean for this project?`, options: [] } });
    parse.mockResolvedValueOnce(response({ title: 'Brochure site', findings: [{ text: 'Create a brochure site.', category: 'confirmed', quote: source, reasoning: 'Explicit goal.', question: null }], languageFlags: [flag('polished'), flag('soon')] }))
      .mockResolvedValueOnce(response({ decision: flag('polished') })).mockResolvedValueOnce(audit(3));
    const brief = await analyzeRequest(source);
    expect(brief.findings.filter(item => item.category === 'unclear').map(item => item.quote)).toEqual(['polished', 'soon']);
    expect(brief.findings.filter(item => item.category === 'confirmed')).toHaveLength(1);
    expect(brief.priorityFindingId).toBe(brief.findings.find(item => item.quote === 'polished')?.id);
  });
  it('does not fall back to an OpenAI key when the Groq key is absent', async () => {
    vi.stubEnv('GROQ_API_KEY', ''); vi.stubEnv('OPENAI_API_KEY', 'test-only-openai');
    await expect(analyzeRequest('Build a website.')).rejects.toThrow('GROQ_NOT_CONFIGURED');
    expect(clientOptions).not.toHaveBeenCalled();
  });
  it('validates model-discovered workflow decisions rather than inventing a launch behavior', async () => {
    const source = 'Allow people to join a queue when the service is full.';
    const raw = { title: 'Service', findings: [{ text: 'Allow joining a queue when full.', category: 'confirmed', quote: source, reasoning: 'Explicit feature.', question: null }] };
    const decision = { text: 'Clarify how a queued person proceeds when availability changes.', category: 'unclear', quote: source, reasoning: 'The next step is unspecified.', question: { kind: 'scenario', scenario: 'Availability returns while someone is queued. What should the service do?', options: ['Proceed automatically without an acceptance step.', 'Ask the queued person to accept before proceeding.'] } };
    parse.mockResolvedValueOnce(response(raw)).mockResolvedValueOnce(response({ decision })).mockResolvedValueOnce(audit(2));
    const brief = await analyzeRequest(source);
    expect(brief.findings.filter(i => i.category === 'confirmed')).toHaveLength(1);
    expect(brief.findings.find(i => i.question?.kind === 'scenario')?.quote).toBe(source);
    expect(brief.priorityFindingId).toBe(brief.findings.find(i => i.question?.kind === 'scenario')?.id);
  });
  it('allows one fresh generation after Groq rejects JSON, without accepting the rejected payload', async () => {
    const sample = workshopPreview();
    parse.mockRejectedValueOnce({ status: 400, code: 'json_validate_failed' }).mockResolvedValueOnce(response({ title: sample.title, findings: sample.findings })).mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(audit(sample.findings.length));
    const brief = await analyzeRequest(workshopRequest);
    expect(brief.mode).toBe('live'); expect(parse).toHaveBeenCalledTimes(4);
    expect(parse.mock.calls[1][0].response_format).toEqual({ type: 'json_object' });
    expect(brief.structuredOutputModes).toEqual(['json_object', 'json_schema', 'json_schema']);
  });
  it('returns longer rate limits to the interface without retrying early', async () => {
    parse.mockRejectedValueOnce({ status: 429, code: 'rate_limit_exceeded', headers: new Headers({ 'retry-after': '120' }) });
    await expect(analyzeRequest('Build a website.')).rejects.toMatchObject({ status: 429 });
    expect(parse).toHaveBeenCalledTimes(1);
  });
  it('waits the full Groq interval and resumes the failed stage without repeating completed analysis', async () => {
    vi.useFakeTimers();
    const sample = workshopPreview();
    parse.mockResolvedValueOnce(response({ title: sample.title, findings: sample.findings }))
      .mockRejectedValueOnce({ status: 429, headers: new Headers({ 'retry-after': '2' }) })
      .mockResolvedValueOnce(response({ decision: null })).mockResolvedValueOnce(audit(sample.findings.length));
    const pending = analyzeRequest(workshopRequest);
    await vi.advanceTimersByTimeAsync(1999);
    expect(parse).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    const brief = await pending;
    expect(parse).toHaveBeenCalledTimes(4);
    expect(parse.mock.calls.filter(([args]) => args.response_format.json_schema?.name === 'scope_findings')).toHaveLength(1);
    expect(brief.rateLimitWaits?.[0]).toMatchObject({ retryAfterSeconds: 2 });
    expect(brief.rateLimitWaits![0].waitedMs).toBeGreaterThanOrEqual(2000);
  });
});
