import { guardConflicts, passagesOf, quantityFacts } from './conflicts';
import { ensureNextActions, priorityQuestion, type Brief, type Finding } from './brief';

// Local, deliberately limited language rules. Unknown passages stay visible for
// human judgement. No provider, sample fixture, storage or generated policy.
const deferred = /\b(after launch|post[- ]launch|later phase|phase (?:two|2)|future phase|not (?:needed|required) (?:at|for) launch)\b/i;
const excluded = /\b(do not|don't|exclude|out of scope|no need for|(?:will|shall|should|can|must) not|won't|cannot|without)\b/i;
const tentative = /\b(maybe|may|might|perhaps|could|possibly|consider|wish|if we|unless)\b/i;
const vague = /\b(modern|quickly|soon|fast|simple|easy|intuitive|user[- ]friendly|beautiful|professional|scalable|robust|polished|asap)\b/gi;
const commitment = /^(?:(?:please\s+)?(?:build|create|design|add|allow|enable|invite|confirm|send|show|keep|provide|include|make|let|support|accept|collect|display|notify|record|require)\b|.{1,100}\b(?:can|should|must|will|shall|need to|needs to)\s+\w|(?:I['’]ll|we['’]ll)\s+\w|there (?:are|is)\s+\d+\b)/i;
const subset = /\bsome\s+(.{1,120}?)\s+(need|require|needs|requires)\s+(.{1,150}?)(?:[.!?;]|$)/i;
const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function basicReview(source: string): Brief {
  const passages = passagesOf(source);
  const quantities = quantityFacts(source);
  const findings: Finding[] = [];
  const add = (quote: string, category: Finding['category'], reasoning: string, text = quote, question?: string, reviewRequired = false) => {
    const item: Finding = { id: crypto.randomUUID(), text, category, quote, reasoning, verification: 'exact', question: question ? { kind: 'direct', scenario: question, options: [] } : null,
      ...(reviewRequired ? { reviewRequired: true, actionNote: 'Read this original passage and edit its wording or remove it. Basic rules cannot confidently interpret it.' } : {}) };
    findings.push(item); return item;
  };
  for (const passage of passages) {
    // Preserve every character of every quote, including long unknown passages.
    if (deferred.test(passage)) { add(passage, 'deferred', 'The source puts this work after launch.'); continue; }
    if (excluded.test(passage)) { add(passage, 'excluded', 'The source explicitly limits or excludes this work.'); continue; }
    if (passage.length > 600 || tentative.test(passage) || passage.endsWith('?')) {
      add(passage, 'unclear', 'This is not a confidently stated launch commitment.', passage, undefined, true); continue;
    }
    const partial = passage.match(subset);
    const qualifiers = [...passage.matchAll(vague)];
    const stated = commitment.test(passage) || !!partial || quantities.some(f => f.quote === passage);
    let requirementId: string | undefined;
    if (stated) {
      // Do not label the vague adjective itself as an agreed implementation.
      const concrete = qualifiers.reduce((text, match) => text.replace(match[0], ''), passage).replace(/ {2,}/g, ' ').replace(/\s+([.!?,])/g, '$1').trim();
      requirementId = add(passage, 'confirmed', 'An explicit commitment or constraint in the source. Basic rules do not infer additional behavior.', concrete).id;
    } else if (!qualifiers.length) {
      add(passage, 'unclear', 'Basic rules cannot safely classify this passage.', passage, undefined, true);
    }
    for (const match of qualifiers) add(match[0], 'unclear', 'This wording does not define a concrete expectation.', `Clarify “${match[0]}”.`, `What does “${match[0]}” mean for this request?`);
    if (partial) {
      const [, subject, verb, action] = partial;
      // A criterion elsewhere can settle a subset rule. Require shared subject
      // AND action words; unrelated conditions do not silently answer it.
      const subjectWords = words(subject);
      const actionWords = words(action).filter(word => !['a', 'an', 'the'].includes(word));
      const settled = passages.some(other => other !== passage && !deferred.test(other) && !excluded.test(other) && !tentative.test(other)
        && /\b(only|if|when|for all|every|all)\b/i.test(other)
        && !/\b(?:only )?some\b/i.test(other)
        && subjectWords.some(word => words(other).includes(word))
        && actionWords.length > 0 && actionWords.every(word => words(other).includes(word)));
      if (!/\b(if|when|only|for)\b/i.test(action) && !settled) {
        const question = `Which ${subject} ${verb} ${action}?`;
        add(passage, 'unclear', 'The request states that a subset needs this step, but does not identify the subset.', question, question).requirementId = requirementId;
      }
    }
  }
  const waiting = passages.find(p => /\b(waiting list|waitlist|queue)\b/i.test(p) && !deferred.test(p) && !excluded.test(p));
  const allocationSettled = passages.some(p => !deferred.test(p) && /\b(invite|invitation|automatically|automatic|allocate|offer)\b/i.test(p) && /\b(person|people|first|next|place|seat|accept|item|reservation)\b/i.test(p));
  if (waiting && /\b(people|person|visitors?|readers?|members?|customers?|employees?|users?|volunteers?|clients?|guests?)\b/i.test(waiting) && !allocationSettled) {
    const item = add(waiting, 'unclear', 'Joining the list is agreed; allocating an available place or item is not.', 'Decide how an opening is allocated.');
    item.question = { kind: 'scenario', scenario: 'When an opening becomes available, should the first person receive it automatically or receive an invitation to accept?', options: ['Allocate the opening to the first person automatically.', 'Invite the first person and allocate it only after they accept.'] };
  }
  const brief: Brief = { title: 'Project brief', source, mode: 'basic', findings: ensureNextActions(findings), summary: findings.filter(f => f.category === 'confirmed').map(f => f.text).join(' ') };
  brief.priorityFindingId = priorityQuestion(brief)?.id;
  return guardConflicts(brief);
}
