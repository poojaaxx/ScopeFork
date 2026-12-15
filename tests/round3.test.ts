import { describe, expect, it } from 'vitest';
import { basicReview } from '../lib/basic-review';
import { applyResolution, copyBrief, openQuestions, undoDecision } from '../lib/brief';
const source = 'Build a booking page for our pottery workshop. The workshop has 20 places. The same workshop has 30 places. Visitors can join a waiting list when it fills up. Add online payments after launch.';
const invitation = 'Invite the first person and confirm their place only after they accept.';
function answer(brief: ReturnType<typeof basicReview>, match: RegExp, reply: string) {
  const q = openQuestions(brief).find(f => match.test(f.question!.scenario))!;
  expect(q).toBeDefined();
  return applyResolution(brief, q.id, reply, reply);
}
describe('Round 3 review state', () => {
  it('keeps disputed capacities open, resolves once with both quotes, and leaves different units and contexts separate', () => {
    const b = basicReview(source), conflict = b.findings.find(f => f.conflict)!;
    expect(conflict.quotes).toEqual(['The workshop has 20 places.', 'The same workshop has 30 places.']);
    expect(b.findings.filter(f => f.category === 'confirmed').some(f => /\b(20|30)\b/.test(f.text))).toBe(false);
    expect(copyBrief(b)).toContain('Conflicting alternative, not agreed: The same workshop has 30 places.');
    const done = applyResolution(b, conflict.id, 'The workshop has 20 places.', 'The workshop has 20 places.');
    expect(done.findings.find(f => f.id === conflict.id)?.quotes).toEqual(conflict.quotes);
    expect(applyResolution(done, conflict.id, '30', '30')).toBe(done);
    for (const text of ['The workshop has 20 places and 30 chairs.', 'The pottery workshop has 20 places. The painting workshop has 30 places.', 'The workshop has 20 places. The workshop has 30 chairs.']) expect(basicReview(text).findings.some(f => f.conflict)).toBe(false);
    expect(basicReview('The workshop has 20 places. The same workshop has 20 places.').findings.some(f => f.conflict)).toBe(false);
    expect(basicReview(source + ' The workshop has 20 places.').findings.find(f => f.conflict)?.quotes).toHaveLength(2);
  });
  it('undo restores one decision and removes dependent rules, preserving history, manual edits and other decisions', () => {
    let b = answer(basicReview(source), /Which value/, 'The workshop has 20 places.');
    const manual = b.findings.find(f => f.text.startsWith('Build'))!;
    manual.text = 'Build our pottery booking page, wording reviewed.'; manual.reviewerEdited = true;
    b = answer(b, /opening becomes/, invitation);
    expect(openQuestions(b).filter(f => f.parentDecisionId)).toHaveLength(1);
    b = answer(b, /expires/, 'The invitation expires after 24 hours; invite the next person.');
    expect(openQuestions(b)).toHaveLength(0);
    const parent = b.history!.find(r => r.reply === invitation)!;
    const undone = undoDecision(b, parent.id);
    expect(openQuestions(undone).some(f => /opening becomes/.test(f.question!.scenario))).toBe(true);
    expect(undone.findings.some(f => f.parentDecisionId === parent.id)).toBe(false);
    expect(undone.findings.find(f => f.id === manual.id)).toBe(manual);
    expect(undone.history!.map(r => r.status)).toEqual(['active', 'undone', 'undone']);
    expect(copyBrief(undone)).not.toContain('24 hours');
    expect(copyBrief(undone)).toContain('[ ] The workshop has 20 places.');
    expect(undoDecision(undone, parent.id)).toBe(undone);
  });
  it('undoing a linked subset answer restores the original requirement and question without quote-based merging', () => {
    let b = basicReview('Members can list seeds. Some listings need approval.');
    const q = openQuestions(b)[0], original = b.findings.find(f => f.id === q.requirementId)!;
    b = applyResolution(b, q.id, 'Imported seeds only.', 'Imported seeds only.');
    b.findings.find(f => f.id === original.id)!.text = 'Later manual wording.';
    b = undoDecision(b, b.history![0].id);
    expect(b.findings.find(f => f.id === original.id)?.text).toBe(original.text);
    expect(openQuestions(b)[0].id).toBe(q.id);
  });
  it('bounded follow-ups generalise to library holds and approval workflows, and skip settled or automatic outcomes', () => {
    for (const prefix of ['Readers can join a waiting list for returned books.', 'Visitors can join a waiting list for a studio.']) {
      const b = answer(basicReview(prefix), /opening/, invitation);
      expect(openQuestions(b)[0].question!.scenario).toMatch(/expires/);
    }
    expect(openQuestions(answer(basicReview('People can join a waiting list. Build the site within 3 days.'), /opening/, invitation))).toHaveLength(1);
    for (const suffix of [' Invitations expire after 2 days.', '']) {
      const reply = suffix ? invitation : 'Allocate the first person automatically.';
      const b = answer(basicReview('People can join a waiting list.' + suffix), /opening/, reply);
      expect(openQuestions(b)).toHaveLength(0);
    }
    let b = answer(basicReview('Employees can submit claims. Some claims need approval.'), /Which claims/, 'Send an approval request and wait until approved before reimbursement.');
    expect(openQuestions(b)[0].question!.scenario).toContain('no response');
    b = answer(b, /no response/, 'Keep the claim pending for manual review.');
    expect(openQuestions(b)).toHaveLength(0);
    expect(b.history).toHaveLength(2);
    expect(openQuestions(basicReview('Build a queue for background jobs.'))).toHaveLength(0);
  });
});
