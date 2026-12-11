import { describe, expect, it } from 'vitest';
import { applyResolution, copyBrief, copyQuestions, validateFindings } from '../lib/brief';
import { workshopPreview, workshopRequest } from '../lib/sample';

describe('evidence and scope boundaries', () => {
  const finding = { text: 'Build online payments.', category: 'confirmed', quote: 'online payments', reasoning: 'Candidate.', question: null };
  it('keeps a valid substring from deferred scope out of launch', () => {
    const [item] = validateFindings({ title: 'Booking', findings: [finding] }, workshopRequest, () => 'stable');
    expect(item.category).toBe('deferred'); expect(item.quote).toBe('online payments');
  });
  it('detects exclusion in surrounding context', () => {
    const [item] = validateFindings({ title: 'Booking', findings: [{ ...finding, quote: 'payments' }] }, 'Do not add payments.', () => 'stable');
    expect(item.category).toBe('excluded');
  });
  it('demotes invented quotes and removes scenario', () => {
    const [item] = validateFindings({ title: 'Booking', findings: [{ ...finding, quote: 'Take payments at launch.' }] }, workshopRequest, () => 'stable');
    expect(item.category).toBe('missing'); expect(item.quote).toBeNull(); expect(item.verification).toBe('unverified');
  });
  it('rejects malformed model responses', () => {
    expect(() => validateFindings({ title: 'Brief', findings: [{ category: 'confirmed' }] }, workshopRequest, () => 'id')).toThrow();
  });
  it('filters a scenario on missing information while preserving the finding for a grounded direct follow-up', () => {
    const [item] = validateFindings({ title: 'Brief', findings: [{ ...finding, text: 'Confirm the required booking fields.', category: 'missing', question: { kind: 'scenario', scenario: 'Which deadline should we choose?', options: ['Tomorrow.', 'Next week.'] } }] }, workshopRequest, () => 'id');
    expect(item.category).toBe('missing'); expect(item.question).toBeNull(); expect(item.text).toBe('Confirm the required booking fields.');
  });
});

describe('reviewer edits and targeted reply approval', () => {
  it('confirms only the answered decision, retaining edits and exact evidence', () => {
    const brief = workshopPreview();
    brief.title = 'My edited title'; brief.summary = 'My edited overview';
    brief.findings[1].text = 'Capacity: twenty seats, including accessible spaces.';
    const decision = brief.findings.find(i => i.question?.kind === 'scenario')!;
    const reply = '  Invite the first person and confirm their place only after they accept.  ';
    const approved = applyResolution(brief, decision.id, reply, 'Invite first; confirm after acceptance.');
    expect(brief.findings.find(i => i.id === decision.id)!.category).toBe('unclear');
    expect(approved.findings[1]).toEqual(brief.findings[1]);
    const changed = approved.findings.find(i => i.id === decision.id)!;
    expect(changed.category).toBe('confirmed'); expect(changed.quote).toBe(decision.quote);
    expect(changed.resolution?.reply).toBe(reply); expect(changed.resolution?.originalText).toBe(decision.text);
    const copied = copyBrief(approved);
    for (const text of ['My edited title', 'My edited overview', brief.findings[1].text, reply, 'Invite first; confirm after acceptance.', workshopRequest]) expect(copied).toContain(text);
    expect(copyQuestions(approved)).not.toContain('Someone cancels');
    expect(approved.findings.filter(i => i.category === 'confirmed')).toHaveLength(4);
    expect(approved.findings.find(i => i.category === 'deferred')!.text).toContain('after launch');
  });
  it('requires a real nonblank reply and an existing question ID', () => {
    const brief = workshopPreview();
    expect(applyResolution(brief, 'sample-4', ' ', 'Invented decision')).toBe(brief);
    expect(applyResolution(brief, 'not-an-id', 'Reply', 'Decision')).toEqual(brief);
    expect(applyResolution(brief, 'sample-2', 'Reply', 'Decision')).toEqual(brief);
  });
  it('copies edited scenario and options without confirming either', () => {
    const brief = workshopPreview(); const item = brief.findings[3];
    item.question!.scenario = 'Our edited client question?'; item.question!.options[0] = 'Our edited option.';
    const output = copyQuestions(brief);
    expect(output).toContain('Our edited client question?'); expect(output).toContain('Our edited option.');
    expect(output).toContain('another approach'); expect(item.category).toBe('unclear');
    expect(copyBrief(brief).split('Unclear — decisions open')[0]).not.toContain('automatically');
  });
});
