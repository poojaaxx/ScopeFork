import { describe, expect, it } from 'vitest';
import { copyBrief, copyQuestions, ensureNextActions, openQuestions, priorityQuestion, reviewerChecks, type Brief, type Finding } from '../lib/brief';
import { workshopPreview } from '../lib/sample';
describe('one consistent action for each unresolved finding', () => {
  it('replaces a filtered scenario with a direct question about the surviving finding', () => {
    const brief = workshopPreview(); brief.findings[3].question = null;
    brief.findings = ensureNextActions(brief.findings);
    const decision = brief.findings[3];
    expect(decision.question?.kind).toBe('direct'); expect(decision.question?.scenario).toContain('opened place');
    expect(openQuestions(brief)).toHaveLength(2);
    expect(copyQuestions(brief)).toContain(decision.question!.scenario);
    expect(copyBrief(brief)).toContain(`Open question: ${decision.question!.scenario}`);
    expect(priorityQuestion(brief)?.id).toBe(decision.id);
  });
  it('converts a scenario demoted to Missing into a direct question, not a silent null', () => {
    const brief = workshopPreview(); brief.findings[3].category = 'missing'; brief.findings[3].quote = null; brief.findings[3].verification = 'missing';
    brief.findings = ensureNextActions(brief.findings);
    expect(brief.findings[3].question?.kind).toBe('direct'); expect(openQuestions(brief)).toHaveLength(2);
  });
  it('does not turn unverified invented evidence into a question for the client', () => {
    const brief = workshopPreview();
    const item: Finding = { ...brief.findings[3], text: 'Build 12 invented pages.', quote: null, category: 'missing', verification: 'unverified' };
    brief.findings = ensureNextActions([item]);
    expect(openQuestions(brief)).toHaveLength(0); expect(reviewerChecks(brief)).toHaveLength(1);
    expect(brief.findings[0].actionNote).toContain('Review the source'); expect(copyQuestions(brief)).not.toContain('12 invented');
  });
  it('clears questions attached to confirmed or deferred facts and handles fully settled briefs', () => {
    const brief = workshopPreview();
    brief.findings = ensureNextActions(brief.findings.filter(i => i.category === 'confirmed' || i.category === 'deferred').map(i => ({ ...i, question: brief.findings[3].question })));
    expect(openQuestions(brief)).toHaveLength(0); expect(reviewerChecks(brief)).toHaveLength(0); expect(priorityQuestion(brief)).toBeUndefined();
    expect(copyQuestions(brief)).toContain('No open questions.'); expect(copyBrief(brief)).toContain('20 places');
  });
  it('treats an empty finding list as settled without redirecting to absent items', () => {
    const brief: Brief = { ...workshopPreview(), findings: [] };
    expect(openQuestions(brief)).toEqual([]); expect(reviewerChecks(brief)).toEqual([]); expect(copyQuestions(brief)).toContain('No open questions.');
  });
  it('removes an unverified duplicate of a surviving grounded question instead of leaving a phantom reviewer check', () => {
    const brief = workshopPreview();
    const decision = { ...brief.findings[4], text: 'Which bookings need approval?', question: { kind: 'direct' as const, scenario: 'Which bookings need approval?', options: [] } };
    brief.findings = ensureNextActions([{ ...decision, id: 'duplicate', question: null, verification: 'unverified' }, decision]);
    expect(brief.findings).toHaveLength(1); expect(reviewerChecks(brief)).toHaveLength(0); expect(openQuestions(brief)).toHaveLength(1);
  });
});
