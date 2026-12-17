import type { Brief, Finding } from './brief';

export const passagesOf = (source: string) => [...new Set(source.split(/(?<=[.!?;])\s+|\r?\n/).map(p => p.trim()).filter(Boolean))];
// Deliberately narrow: one asserted quantity, one subject, one unit, no clause
// qualifiers. Ambiguous comparisons stay passages for human review.
export function quantityFacts(source: string) {
  const facts: { quote: string; entity: string; unit: string; value: string }[] = [];
  for (const quote of passagesOf(source)) {
    const match = quote.match(/^(?:the|our|my|this)\s+(same\s+)?([\p{L}][\p{L} '-]{0,70}?)\s+(?:has|holds|accommodates)\s+(\d+)\s+(places?|seats?|chairs?|rooms?|tickets?|people|members?|volunteers?|items?)[.!]?$/iu);
    if (!match) continue;
    let entity = match[2].toLowerCase().trim();
    if (match[1]) entity = [...facts].reverse().find(f => f.entity === entity || f.entity.endsWith(' ' + entity))?.entity ?? entity;
    facts.push({ quote, entity, value: match[3], unit: match[4].toLowerCase().replace(/s$/, '') });
  }
  return facts;
}
export function guardConflicts(brief: Brief): Brief {
  const groups = new Map<string, ReturnType<typeof quantityFacts>>();
  for (const fact of quantityFacts(brief.source)) {
    const key = fact.entity + ':' + fact.unit;
    groups.set(key, [...(groups.get(key) ?? []), fact]);
  }
  let findings = brief.findings;
  for (const facts of groups.values()) {
    if (new Set(facts.map(f => Number(f.value))).size < 2) continue;
    const quotes = facts.map(f => f.quote);
    if (findings.some(f => f.conflict && f.quotes?.join('\n') === quotes.join('\n'))) continue;
    // Evidence identifies the source context; wording identifies the numeric
    // decision. Sharing a quote is not enough to merge distinct requirements.
    findings = findings.filter(item => {
      if (!item.quote || !quotes.some(quote => quote.includes(item.quote!) || item.quote!.includes(quote))) return true;
      const statement = facts.some(f => new RegExp('\\b' + f.value + '\\b').test(item.text) && new RegExp('\\b' + f.unit + 's?\\b', 'i').test(item.text));
      const question = item.question?.scenario ?? '';
      const numericChoice = /^(?:(?:which|what)\s+(?:(?:confirmed|workshop|total|maximum|final|actual)\s+)*(?:capacity|limit|number|quantity|value)\b|how many\b|(?:please\s+)?(?:confirm|choose|select)\s+(?:the\s+)?(?:capacity|limit|number|quantity|value)\b)/i.test(question)
        && /\b(limit|apply|confirm\w*|agree\w*|use|value|choose|correct|final|how many)\b/i.test(question);
      const sameUnit = facts.some(f => new RegExp('\\b' + f.unit + 's?\\b', 'i').test(question + ' ' + (item.question?.options.join(' ') ?? ''))
        || (['place','seat','people'].includes(f.unit) && /\bcapacity\b/i.test(question)));
      return !statement && !(numericChoice && sameUnit);
    });
    const question = 'Which value has the client confirmed for ' + facts[0].entity + ' (' + facts[0].unit + ')?';
    const conflict: Finding = {
      id: crypto.randomUUID(), category: 'unclear', text: 'Conflicting values for ' + facts[0].entity + ' (' + facts[0].unit + ').',
      quote: quotes[0], quotes, conflict: { alternatives: quotes },
      verification: 'exact', reasoning: 'These statements give different quantities for the same subject and unit. Neither value is agreed.',
      question: { kind: 'direct', scenario: question, options: [] },
    };
    findings = [...findings, conflict];
  }
  // Summary must not inadvertently promote disputed quantities.
  return findings === brief.findings ? brief : { ...brief, findings, summary: findings.filter(f => f.category === 'confirmed').map(f => f.text).join(' '), priorityFindingId: findings.find(f => f.conflict)?.id };
}
