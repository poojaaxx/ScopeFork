import choice from './fixtures/capacity-choice-review.json';
import { expect, it } from 'vitest';
import { ensureHandover } from '../lib/handover';
import { guardConflicts } from '../lib/conflicts';
import { applyResolution, openQuestions, undoDecision, type Brief } from '../lib/brief';
import captured from './fixtures/capacity-focused-review.json';
it('preserves the missing handover after accepting a capacity-focused live result, with dependent undo', () => {
  const brief = ensureHandover(guardConflicts(structuredClone(captured) as Brief));
  const conflict = brief.findings.find(f => f.conflict)!;
  const capacity = applyResolution(brief, conflict.id, '20 places', 'The workshop has 20 places.');
  expect(capacity.findings.find(f => f.id === conflict.id)?.reasoning).toContain('approved by the reviewer');
  const allocation = openQuestions(capacity).find(f => f.quote?.includes('waiting list'))!;
  expect(allocation.question?.scenario).toMatch(/opening becomes/);
  expect(ensureHandover(brief)).toBe(brief);
  const next = applyResolution(capacity, allocation.id, 'Invite the first person and confirm after they accept.', 'Invite the first person and confirm after they accept.');
  expect(openQuestions(next).filter(f => f.parentDecisionId)).toHaveLength(1);
  const undone = undoDecision(next, next.history![1].id);
  expect(undone.findings.find(f => f.id === conflict.id)?.resolution).toBeDefined();
  expect(undone.findings.some(f => f.parentDecisionId)).toBe(false);
});
it('does not confuse eligibility with allocation or repeat an existing allocation question', () => {
  const brief = structuredClone(captured) as Brief;
  brief.findings.push({ id:'eligibility',text:'Who may join?',category:'unclear',quote:'Visitors can join a waiting list when it fills up.',verification:'exact',reasoning:'Test unrelated eligibility',question:{kind:'direct',scenario:'Which visitors can join the waiting list?',options:[]} });
  expect(ensureHandover(brief).findings).toHaveLength(brief.findings.length+1);
  brief.findings.push({ ...brief.findings.at(-1)!,id:'allocation',question:{kind:'direct',scenario:'When a place opens, who receives an invitation?',options:[]} });
  expect(ensureHandover(brief)).toBe(brief);
});
it('skips explicit invitation acceptance and automatic rules, but an expiry policy alone does not settle allocation', () => {
  const brief = structuredClone(captured) as Brief;
  for (const rule of ['Invite the first person and confirm only after they accept.','Allocate a place to the next person automatically.']) {
    expect(ensureHandover({...brief,source:brief.source+' '+rule})).toEqual({...brief,source:brief.source+' '+rule});
  }
  expect(ensureHandover({...brief,source:brief.source+' Invitations expire after a day; contact the next person.'}).findings.length).toBeGreaterThan(brief.findings.length);
});

it('replaces an alternative-worded capacity choice but preserves a distinct eligibility question sharing its quote', () => {
  const brief = structuredClone(choice) as Brief;
  brief.findings.push({id:'eligibility',category:'unclear',text:'Attendees counted towards capacity',quote:'The same workshop has 30 places.',verification:'exact',reasoning:'Independent criterion',question:{kind:'direct',scenario:'Which attendees count towards capacity?',options:[]}});
  const guarded = ensureHandover(guardConflicts(brief));
  expect(guarded.findings.some(f => f.id === 'eligibility')).toBe(true);
  expect(guarded.findings.filter(f => f.question?.scenario.includes('Which capacity limit'))).toHaveLength(0);
  expect(guarded.findings.filter(f => f.conflict)).toHaveLength(1);
  const conflict = guarded.findings.find(f => f.conflict)!;
  const resolved = applyResolution(guarded, conflict.id, '20 places', 'The workshop has 20 places.');
  expect(openQuestions(resolved)).toHaveLength(2); // Allocation and the independent criterion.
});
it('guards capacity assertions quoted as a longer passage without swallowing a separate unit',()=>{
 const brief=structuredClone(choice) as Brief;
 brief.findings[1].quote='The workshop has 20 places. The same workshop has 30 places.';
 brief.findings.push({...brief.findings[1],id:'chairs',text:'Provide 30 chairs.'});
 const guarded=guardConflicts(brief);
 expect(guarded.findings.filter(f=>f.category==='confirmed').some(f=>f.text==='The workshop has 20 places.')).toBe(false);
 expect(guarded.findings.some(f=>f.id==='chairs')).toBe(true);
});

it('keeps the separately labelled fixed preview unchanged',()=>{
 const sample={...structuredClone(captured),mode:'sample'} as Brief;
 expect(ensureHandover(sample)).toBe(sample);
});
