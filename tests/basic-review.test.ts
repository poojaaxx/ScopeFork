import { describe, expect, it } from 'vitest';
import { basicReview } from '../lib/basic-review';
import { applyResolution, copyBrief, copyQuestions, openQuestions, reviewerChecks } from '../lib/brief';
import { workshopRequest } from '../lib/sample';

describe('conservative browser review of actual input, without a model', () => {
  it('keeps reservations and the partial approval rule separate and preserves edits, reply and evidence', () => {
    const source = 'Employees can reserve shared equipment. Some reservations need approval.';
    const brief = basicReview(source);
    expect(brief.mode).toBe('basic'); expect(brief.source).toBe(source);
    expect(brief.findings.filter(f => f.category === 'confirmed').map(f => f.text)).toEqual(['Employees can reserve shared equipment.', 'Some reservations need approval.']);
    const [question] = openQuestions(brief);
    expect(question.question?.scenario).toBe('Which reservations need approval?');
    expect(question.quote).toBe('Some reservations need approval.');
    brief.findings[0].text = 'Employees can reserve shared equipment, reviewed wording.';
    const changed = applyResolution(brief, question.id, 'Only off-site reservations need approval.', 'Require approval for off-site reservations only.');
    const copied = copyBrief(changed);
    for (const value of [source, brief.findings[0].text, 'Only off-site reservations need approval.', question.quote!]) expect(copied).toContain(value);
    expect(copied).toContain('Basic review · processed in this browser'); expect(copied).not.toContain('Model-assisted');
    expect(openQuestions(changed)).toHaveLength(0);
  });
  it('uses wording from a different domain without manufacturing a policy or actor', () => {
    const source = 'Create a donation form. Some donations require a receipt. Add recurring donations after launch.';
    const brief = basicReview(source);
    expect(openQuestions(brief).map(f => f.question?.scenario)).toEqual(['Which donations require a receipt?']);
    expect(brief.findings.find(f => f.category === 'deferred')?.quote).toBe('Add recurring donations after launch.');
    expect(brief.findings.filter(f => f.category === 'confirmed').some(f => /recurring/.test(f.text))).toBe(false);
    expect(brief.findings.every(f => !f.quote || source.includes(f.quote))).toBe(true);
    expect(copyQuestions(brief)).not.toMatch(/manager|threshold|workshop/);
    expect(openQuestions(brief)[0].question?.scenario).not.toMatch(/\d/);
  });
  it('keeps explicit acceptance behavior and capacity, and does not reopen the settled workshop choice', () => {
    const source = `${workshopRequest} Invite the first person and confirm their place only after they accept.`;
    const brief = basicReview(source);
    expect(brief.findings.filter(f => f.category === 'confirmed').map(f => f.text)).toContain('There are 20 places.');
    expect(brief.findings.filter(f => f.category === 'confirmed').map(f => f.text)).toContain('Invite the first person and confirm their place only after they accept.');
    expect(openQuestions(brief)).toHaveLength(0);
    expect(brief.findings.find(f => /payments/.test(f.text))?.category).toBe('deferred');
  });
  it('skips a subset question when a relevant criterion is supplied elsewhere, but not for unrelated rules', () => {
    const base = 'Employees can reserve shared equipment. Some reservations need approval.';
    expect(openQuestions(basicReview(base + ' Approval is required only for off-site reservations.'))).toHaveLength(0);
    expect(openQuestions(basicReview(base + ' Notifications go only to employees.'))).toHaveLength(1);
    expect(openQuestions(basicReview(base + ' Only some reservations need approval.'))).not.toHaveLength(0);
    expect(openQuestions(basicReview('Some claims need manager review. Only managers can view claims.'))).toHaveLength(1);
    expect(openQuestions(basicReview('Some donations require a receipt if the donor requests one.'))).toHaveLength(0);
  });
  it('flags vague wording without guessing dates or page counts; unknown and tentative passages need judgement', () => {
    const source = 'Build a modern portfolio website quickly. I’ll supply the photos. Maybe add a shop. Purple triangles everywhere.';
    const brief = basicReview(source);
    expect(openQuestions(brief).map(f => f.quote)).toEqual(['modern', 'quickly']);
    expect(brief.findings.filter(f => f.category === 'confirmed').map(f => f.text).join(' ')).toContain('supply the photos');
    expect(reviewerChecks(brief).map(f => f.quote)).toEqual(['Maybe add a shop.', 'Purple triangles everywhere.']);
    expect(brief.findings.filter(f => f.category === 'confirmed').some(f => /shop|triangles|modern|quickly|\d/.test(f.text))).toBe(false);
    expect(brief.findings.every(f => !f.quote || source.includes(f.quote))).toBe(true);
  });
  it('does not split decimal constraints into a different confirmed quantity or promote tentative commitments', () => {
    const brief = basicReview('There are 20.5 hours available. We may add reports. We will not add payments.');
    expect(brief.findings[0].text).toBe('There are 20.5 hours available.');
    expect(brief.findings[1].reviewRequired).toBe(true);
    expect(brief.findings[2].category).toBe('excluded');
  });
});
