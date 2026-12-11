import { type Brief, validateFindings } from './brief';
export const workshopRequest = 'Build a booking page for my workshop. There are 20 places. People should be able to join a waiting list if it fills up. Add online payments after launch.';
// Deliberately a fixed, labelled fixture. Never used as an API fallback.
export function workshopPreview(): Brief {
  let n = 0;
  const raw = { title: 'Workshop booking page', findings: [
    { text: 'Build a booking page for the workshop.', category: 'confirmed', quote: 'Build a booking page for my workshop.', reasoning: 'The client explicitly requests a booking page.', question: null },
    { text: 'Limit the workshop to 20 places.', category: 'confirmed', quote: 'There are 20 places.', reasoning: 'Capacity is explicitly stated.', question: null },
    { text: 'Let people join a waiting list when the workshop is full.', category: 'confirmed', quote: 'People should be able to join a waiting list if it fills up.', reasoning: 'Joining the waiting list is confirmed. Allocating an opened place is a separate decision.', question: null },
    { text: 'Decide how an opened place is offered to the waiting list.', category: 'unclear', quote: 'People should be able to join a waiting list if it fills up.', reasoning: 'A waiting list does not tell us how to handle a cancellation. Automatic booking and an invitation require different flows.', question: { kind: 'scenario', scenario: 'Someone cancels and a place opens up. What should happen to the first person on the waiting list?', options: ['Give them the place automatically, with no acceptance step.', 'Send an invitation and confirm the place only when they accept.'] } },
    { text: 'Confirm the information needed to book a place.', category: 'missing', quote: null, reasoning: 'Booking fields have not been specified.', question: { kind: 'direct', scenario: 'What information should a person provide when booking a workshop place?', options: [] } },
    { text: 'Add online payments after launch.', category: 'deferred', quote: 'Add online payments after launch.', reasoning: 'The client explicitly places payments after launch.', question: null },
  ]};
  return { title: raw.title, summary: 'A booking page for a 20-place workshop, with a waiting list when it fills up.', source: workshopRequest, findings: validateFindings(raw, workshopRequest, () => `sample-${++n}`), mode: 'sample' };
}
