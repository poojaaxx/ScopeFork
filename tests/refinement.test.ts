import { describe, expect, it } from 'vitest';
import { basicReview } from '../lib/basic-review';
import { applyResolution, copyBrief, openQuestions, resolutionTarget } from '../lib/brief';

const source = 'Build a seed exchange page for our garden club. Members can list seeds. Some listings need approval. Add delivery tracking after launch.';
const reply = 'Only listings for imported seeds need approval.';

describe('approval refines its explicitly related requirement', () => {
  it('updates the existing rule once, preserving its ID, evidence, reply, manual edits and deferred scope', () => {
    const brief = basicReview(source);
    const decision = openQuestions(brief)[0];
    const requirement = brief.findings.find(f => f.id === decision.requirementId)!;
    expect(requirement.text).toBe('Some listings need approval.');
    const listing = brief.findings.find(f => f.text === 'Members can list seeds.')!;
    listing.text = 'Garden club members can list seeds for exchange.';
    brief.summary = 'My manually edited overview.';
    const result = applyResolution(brief, decision.id, reply, reply);
    const updated = result.findings.find(f => f.id === requirement.id)!;
    expect(updated.text).toBe(reply); expect(updated.quote).toBe('Some listings need approval.');
    expect(updated.resolution).toMatchObject({ reply, approvedText: reply, originalText: requirement.text, originalCategory: 'confirmed' });
    expect(updated.question).toEqual(decision.question);
    expect(result.findings.filter(f => f.category === 'confirmed')).toHaveLength(3);
    expect(result.findings.some(f => f.id === decision.id)).toBe(false);
    expect(result.findings.find(f => f.id === listing.id)).toBe(listing);
    expect(result.summary).toBe(brief.summary); expect(openQuestions(result)).toHaveLength(0);
    const copied = copyBrief(result), checklist = copied.split('\n').filter(line => line.startsWith('[ ] '));
    expect(checklist.filter(line => /listings.*approval/i.test(line))).toEqual([`[ ] ${reply}`]);
    for (const text of [listing.text, `Client reply: “${reply}”`, 'Original quote: “Some listings need approval.”', 'Change approved by reviewer.']) expect(copied).toContain(text);
    expect(checklist.some(line => /delivery tracking/i.test(line))).toBe(false);
    expect(result.findings.find(f => f.category === 'deferred')).toEqual(brief.findings.find(f => f.category === 'deferred'));
    expect(requirement.text).toBe('Some listings need approval.');
  });
  it('does not merge distinct requirements just because they share an exact quote', () => {
    const brief = basicReview(source), decision = openQuestions(brief)[0];
    const requirement = resolutionTarget(brief, decision.id)!;
    const distinct = { ...requirement, id: 'independent-review-display', text: 'Show approval status on each listing.' };
    brief.findings.push(distinct);
    const result = applyResolution(brief, decision.id, reply, reply);
    expect(result.findings.find(f => f.id === distinct.id)).toBe(distinct);
    expect(result.findings.find(f => f.id === requirement.id)?.text).toBe(reply);
    const unlinked = { ...decision, id: 'independent-process', requirementId: undefined };
    brief.findings.push(unlinked);
    const separate = applyResolution(brief, unlinked.id, 'Display approval status to members.', 'Display approval status to members.');
    expect(separate.findings.find(f => f.id === requirement.id)).toBe(requirement);
    expect(separate.findings.find(f => f.id === unlinked.id)?.text).toBe('Display approval status to members.');
  });
  it('ignores stale or non-confirmed targets rather than overwriting an unrelated item', () => {
    const brief = basicReview(source), decision = openQuestions(brief)[0];
    decision.requirementId = brief.findings.find(f => f.category === 'deferred')!.id;
    const result = applyResolution(brief, decision.id, reply, reply);
    expect(result.findings.find(f => f.category === 'deferred')).toEqual(brief.findings.find(f => f.category === 'deferred'));
    expect(result.findings.find(f => f.id === decision.id)?.resolution?.reply).toBe(reply);
  });
});
