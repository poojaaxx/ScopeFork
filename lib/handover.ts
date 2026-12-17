import type { Brief, Finding } from './brief';
import { passagesOf } from './conflicts';
const futureOrNegative = /\b(after launch|post[- ]launch|later phase|phase (?:two|2)|future phase|do not|don't|without|must not|will not|won't)\b/i;
export function handoverFinding(source: string): Finding | undefined {
  const passages = passagesOf(source).filter(p => !futureOrNegative.test(p));
  const waiting = passages.find(p => /\b(waiting list|waitlist|queue)\b/i.test(p)
    && /\b(people|person|visitors?|readers?|members?|customers?|employees?|users?|volunteers?|clients?|guests?)\b/i.test(p));
  if (!waiting) return;
  const settled = passages.some(p => /\b(person|people|first|next|place|seat|item|reservation)\b/i.test(p)
    && (/\b(automatically|automatic)\b/i.test(p)
      || (/\b(invite|invitations?|offer)\b/i.test(p) && /\b(accept|accepts|accepted|acceptance)\b/i.test(p))));
  if (settled) return;
  return {
    id: crypto.randomUUID(), text: 'Decide how an opening is allocated.', category: 'unclear',
    quote: waiting, verification: 'exact',
    reasoning: 'Joining the list is agreed; allocating an available place or item is not.',
    question: { kind: 'scenario', scenario: 'When an opening becomes available, should the first person receive it automatically or receive an invitation to accept?',
      options: ['Allocate the opening to the first person automatically.', 'Invite the first person and allocate it only after they accept.'] },
  };
}
// A live model may focus on capacity and omit the next handover decision.
// Add only the source-supported question; keep the model's existing question
// when it already asks about this transition, rather than merging by quote alone.
export function ensureHandover(brief: Brief): Brief {
  if (brief.mode === 'sample') return brief;
  const candidate = handoverFinding(brief.source);
  if (!candidate) return brief;
  const existing = brief.findings.some(f => f.question && f.quote && candidate.quote
    && (candidate.quote.includes(f.quote) || f.quote.includes(candidate.quote))
    && (/\b(allocat\w*|invit\w*|automatic\w*)\b/i.test(f.question.scenario)
      || (/\b(when|after|opening|available|opened|opens|cancel\w*|vacan\w*)\b/i.test(f.question.scenario)
        && /\b(place|seat|spot|first|next|wait\w*)\b/i.test(f.question.scenario))));
  return existing ? brief : { ...brief, findings: [...brief.findings, candidate] };
}
