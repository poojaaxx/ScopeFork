import { z } from 'zod';
import { followUp } from './follow-ups';

export const categories = ['confirmed', 'unclear', 'missing', 'deferred', 'excluded'] as const;
export type Category = typeof categories[number];
const questionText = z.string().min(10).max(600).describe('The full client-facing question text, for BOTH direct and scenario questions. Always a string, never null.');
export const directQuestionSchema = z.object({ kind: z.literal('direct'), scenario: questionText, options: z.array(z.string()).length(0) });
export const questionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('scenario'), scenario: questionText, options: z.array(z.string().min(1).max(250)).length(2) }),
  directQuestionSchema,
]);
export const findingSchema = z.object({
  text: z.string().min(1).max(600),
  category: z.enum(categories),
  quote: z.string().min(1).max(2000).nullable(),
  reasoning: z.string().min(1).max(700),
  question: questionSchema.nullable(),
});
export const analysisSchema = z.object({
  title: z.string().min(1).max(140),
  findings: z.array(findingSchema).min(1).max(30),
});
export type ModelAnalysis = z.infer<typeof analysisSchema>;
export type Finding = z.infer<typeof findingSchema> & {
  id: string;
  verification: 'exact' | 'unverified' | 'missing';
  reviewerEdited?: boolean;
  actionNote?: string;
  reviewRequired?: boolean;
  // An explicitly generated refinement of this requirement, not a quote match.
  requirementId?: string;
  quotes?: string[];
  conflict?: { alternatives: string[] };
  parentDecisionId?: string;
  answerEvidence?: string;
  resolution?: { decisionId?: string; reply: string; approvedText: string; originalText: string; originalCategory: Category };
};
export type DecisionRecord = {
  id: string; questionId: string; question: string; reply: string;
  targetId: string; before: Finding; decisionBefore: Finding;
  targetIndex: number; questionIndex: number; afterText: string;
  parentDecisionId?: string; status: 'active' | 'undone';
};
export type Brief = { history?: DecisionRecord[]; title: string; summary: string; source: string; findings: Finding[]; mode: 'live' | 'sample' | 'basic'; model?: string; provider?: 'Groq'; providerResponseIds?: string[]; structuredOutputModes?: Array<'json_schema' | 'json_object'>; rateLimitWaits?: Array<{ retryAfterSeconds: number; waitedMs: number }>; priorityFindingId?: string };

export const isOpenFinding = (item: Finding) => !item.resolution && (item.category === 'unclear' || item.category === 'missing');
export function ensureNextActions(findings: Finding[]): Finding[] {
  const actions = findings.map(item => {
    if (!isOpenFinding(item)) return item.resolution ? item : { ...item, question: null };
    if (item.reviewRequired) return { ...item, question: null };
    if (item.verification === 'unverified') return { ...item, question: null, actionNote: 'Review the source before using this unverified suggestion, or remove it.' };
    if (item.question && (item.question.kind !== 'scenario' || item.category === 'unclear')) return item;
    const topic = item.text.trim().replace(/^(?:please\s+)?(?:clarify|confirm|decide|determine)\s+/i, '').replace(/^(?:no(?: specification of)?|missing)\s+/i, '').replace(/\s+(?:provided|specified)\.?$/i, '').replace(/[.!?]+$/, '').slice(0, 470) || 'this decision';
    const scenario = item.text.trim().endsWith('?') && item.text.trim().length >= 10 ? item.text.trim() : `What should we agree about ${topic}?`;
    return { ...item, question: { kind: 'direct' as const, scenario, options: [] }, actionNote: 'Ask directly; no implementation choice has been assumed.' };
  });
  const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return actions.filter(item => item.verification !== 'unverified' || !actions.some(other => other.id !== item.id && other.question && key(other.question.scenario) === key(item.text)));
}
export function openQuestions(brief: Brief): Finding[] { return brief.findings.filter(item => isOpenFinding(item) && item.question); }
export function reviewerChecks(brief: Brief): Finding[] { return brief.findings.filter(item => isOpenFinding(item) && !item.question); }
export function priorityQuestion(brief: Brief): Finding | undefined {
  const open = openQuestions(brief);
  return open.find(item => item.id === brief.priorityFindingId) ?? open.find(item => item.question?.kind === 'scenario') ?? open[0];
}

// Check the whole sentence around every occurrence, not only the supplied substring.
export function evidenceCategory(source: string, quote: string): 'deferred' | 'excluded' | null {
  let start = source.indexOf(quote);
  const signals: Array<'deferred' | 'excluded' | null> = [];
  while (start !== -1) {
    const before = source.slice(0, start).search(/[^.!?\n]*$/);
    const tail = source.slice(start + quote.length).search(/[.!?\n]/);
    const end = /[.!?\n]$/.test(quote) ? start + quote.length : tail < 0 ? source.length : start + quote.length + tail;
    const sentence = source.slice(before, end);
    signals.push(/\b(after launch|post[- ]launch|later phase|phase (?:two|2)|future phase|not (?:needed|required) (?:at|for) launch)\b/i.test(sentence) ? 'deferred' : /\b(do not|don't|exclude|out of scope|no need for|without|must not)\b/i.test(sentence) ? 'excluded' : null);
    start = source.indexOf(quote, start + 1);
  }
  // A conflicting occurrence also prevents silent launch confirmation.
  return signals.includes('excluded') ? 'excluded' : signals.includes('deferred') ? 'deferred' : null;
}

export function validateFindings(raw: unknown, source: string, id: () => string): Finding[] {
  return analysisSchema.parse(raw).findings.map((candidate) => {
    const item = candidate.question?.kind === 'scenario' && candidate.category !== 'unclear' ? { ...candidate, question: null } : candidate;
    if (item.question && ((item.question.kind === 'scenario' && item.question.options.length < 2) || (item.question.kind === 'direct' && item.question.options.length !== 0))) throw new Error('Invalid question options');
    if (item.category === 'missing') return { ...item, id: id(), quote: null, verification: 'missing' as const };
    if (!item.quote || !source.includes(item.quote)) return {
      ...item, id: id(), category: 'missing' as const, quote: null, question: null,
      reasoning: 'The proposed finding could not be verified against the original request. Review before including it.',
      verification: 'unverified' as const,
    };
    const guarded = evidenceCategory(source, item.quote);
    return { ...item, id: id(), category: guarded ?? item.category, question: guarded ? null : item.question, verification: 'exact' as const };
  });
}

export function resolutionTarget(brief: Brief, id: string): Finding | undefined {
  const decision = brief.findings.find(item => item.id === id && item.question && !item.resolution);
  if (!decision) return;
  return brief.findings.find(item => item.id === decision.requirementId && item.id !== id && item.category === 'confirmed' && !item.resolution) ?? decision;
}

export function applyResolution(brief: Brief, id: string, reply: string, approvedText: string): Brief {
  if (!reply.trim() || !approvedText.trim()) return brief;
  const decision = brief.findings.find(item => item.id === id), target = resolutionTarget(brief, id);
  if (!decision || !target) return brief;
  const record: DecisionRecord = {
    id: crypto.randomUUID(), questionId: id, question: decision.question!.scenario, reply,
    targetId: target.id, before: structuredClone(target), decisionBefore: structuredClone(decision),
    targetIndex: brief.findings.indexOf(target), questionIndex: brief.findings.indexOf(decision),
    afterText: approvedText, parentDecisionId: decision.parentDecisionId, status: 'active',
  };
  const findings = brief.findings.filter(item => target.id === id || item.id !== id).map(item => item.id === target.id ? {
    ...item, text: approvedText, category: 'confirmed' as const, question: decision.question,
    reasoning: 'The client reply was approved by the reviewer. Original evidence and the exact reply are retained below.',
    resolution: { decisionId: record.id, reply, approvedText, originalText: item.text, originalCategory: item.category },
  } : item);
  const next = { ...brief, findings, history: [...(brief.history ?? []), record] };
  const follow = followUp(next, record);
  return follow ? { ...next, findings: [...findings, follow] } : next;
}

export function undoImpact(brief: Brief, id: string): DecisionRecord[] {
  const selected = brief.history?.find(record => record.id === id && record.status === 'active');
  if (!selected) return [];
  const ids = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const record of brief.history ?? []) {
      if (record.status === 'active' && record.parentDecisionId && ids.has(record.parentDecisionId) && !ids.has(record.id)) {
        ids.add(record.id); changed = true;
      }
    }
  }
  return (brief.history ?? []).filter(record => ids.has(record.id) && record.status === 'active');
}
export function undoDecision(brief: Brief, id: string): Brief {
  const impact = undoImpact(brief, id), record = impact.find(item => item.id === id);
  if (!record) return brief;
  const ids = new Set(impact.map(item => item.id));
  const findings = brief.findings.filter(item => !(item.parentDecisionId && ids.has(item.parentDecisionId)) && item.id !== record.targetId && item.id !== record.questionId);
  findings.splice(Math.min(record.targetIndex, findings.length), 0, structuredClone(record.before));
  if (record.targetId !== record.questionId) findings.splice(Math.min(record.questionIndex, findings.length), 0, structuredClone(record.decisionBefore));
  return { ...brief, findings, history: brief.history?.map(item => ids.has(item.id) ? { ...item, status: 'undone' } : item) };
}
export const sourceQuotes = (item: Finding): string[] => item.quotes ?? (item.quote ? [item.quote] : []);

export function copyBrief(brief: Brief): string {
  const names: Record<Category, string> = { confirmed: 'Confirmed launch checklist', unclear: 'Unclear — decisions open', missing: 'Missing — to be confirmed', deferred: 'Deferred — outside launch', excluded: 'Explicit exclusions — outside launch' };
  return [brief.title, brief.mode === 'sample' ? 'WORKSHOP PREVIEW — fixture, not live model analysis' : brief.mode === 'basic' ? 'Basic review · processed in this browser — rules, not live model analysis' : `Model-assisted draft (${brief.model ?? 'configured model'}) — reviewer edits included`, '', brief.summary, ...categories.flatMap(category => [
    '', names[category], ...brief.findings.filter(i => i.category === category).flatMap(i => [
      `${category === 'confirmed' ? '[ ]' : '-'} ${i.text}${category === 'missing' ? ' — To be confirmed' : ''}`,
      ...(i.reviewerEdited ? ['  Wording edited by reviewer; source evidence unchanged.'] : []),
      ...sourceQuotes(i).map(quote => '  Original quote: “' + quote + '”'),
      ...(i.answerEvidence ? ['  Based on approved client reply: “' + i.answerEvidence + '”'] : []),
      ...(isOpenFinding(i) && i.conflict ? i.conflict.alternatives.map(text => '  Conflicting alternative, not agreed: ' + text) : []),
      ...(isOpenFinding(i) && i.question ? [`  Open question: ${i.question.scenario}`, ...i.question.options.map(option => `  Possibility, not agreed: ${option}`)] : []),
      ...(isOpenFinding(i) && !i.question ? [`  Reviewer check: ${i.actionNote ?? 'evidence needs review before sharing.'}`] : []),
      ...(i.resolution ? [`  Client reply: “${i.resolution.reply}”`, '  Change approved by reviewer.'] : []),
    ]),
  ]), '', 'Original request', brief.source].join('\n');
}
export function copyQuestions(brief: Brief): string {
  const open = openQuestions(brief);
  return [ `Questions for ${brief.title}`, ...(brief.mode === 'sample' ? ['WORKSHOP PREVIEW — fixture, not live model analysis'] : brief.mode === 'basic' ? ['Basic review · processed in this browser — not live model analysis'] : []), ...open.flatMap((i, n) => [
    '', `${n + 1}. ${i.question!.scenario}`, ...i.question!.options.map((o, ix) => `   ${String.fromCharCode(65 + ix)}. ${o}`), ...(i.question!.kind === 'scenario' ? ['   Or tell us another approach.'] : []),
  ]), ...(open.length ? [] : ['No open questions.'])].join('\n');
}
