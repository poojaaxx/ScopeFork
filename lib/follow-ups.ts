import type { Brief, DecisionRecord, Finding } from './brief';

// One generation only. A reply is evidence, never silently a new client rule.
export function followUp(brief: Brief, record: DecisionRecord): Finding | undefined {
  if (record.parentDecisionId) return;
  const reply = record.afterText;
  const passages = [brief.source, ...(brief.history ?? []).filter(r => r.status === 'active').map(r => r.reply)]
    .flatMap(text => text.split(/(?<=[.!?;])\s+|\r?\n/));
  const settles = (topic: RegExp) => passages.some(text => topic.test(text)
    && /\b(expir\w*|timeout|time out|within|after \w+ (?:hours?|days?|minutes?)|\d+\s*(?:hours?|days?|minutes?)|no response|does not respond|don't respond|never expires|no expiry)\b/i.test(text));
  let question: string | undefined;
  if (/\b(invite|invitation|offer)\b/i.test(reply) && /\b(accept|accepts|accepted)\b/i.test(reply)
    && !/\b(automatically|automatic|do not invite|don't invite|without invit)\b/i.test(reply)) {
    if (settles(/\b(invitat\w*|invit\w*|offer\w*|accept\w*)\b/i)) return;
    question = 'What should happen if the invitation expires before they accept?';
  } else if (/\b(send|request|submit)\b/i.test(reply) && /\b(approval|approve)\b/i.test(reply)
    && /\b(wait|before|until)\b/i.test(reply)) {
    if (settles(/\b(approval|approv\w*)\b/i)) return;
    question = 'What should happen if the approval request receives no response?';
  }
  if (!question || brief.findings.some(f => f.question?.scenario === question)) return;
  return {
    id: crypto.randomUUID(), text: question, category: 'missing', quote: null,
    verification: 'missing', parentDecisionId: record.id, answerEvidence: reply,
    reasoning: 'This approved process introduces a response-dependent step. Its unanswered outcome affects implementation.',
    question: { kind: 'direct', scenario: question, options: [] },
  };
}
