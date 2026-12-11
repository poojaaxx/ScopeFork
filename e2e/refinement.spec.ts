import { expect, test } from '@playwright/test';
import { acceptLiveCandidate } from './helpers';
import type { Brief } from '../lib/brief';

const source = 'Build a seed exchange page for our garden club. Members can list seeds. Some listings need approval. Add delivery tracking after launch.';
const edit = 'Garden club members can list seeds for exchange.';
const reply = 'Only listings for imported seeds need approval.';

test('seed rule is refined once after approval, with a cancellable preview and no Groq dependency', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/analyze', route => route.fulfill({ status: 503, json: { error: 'Provider unavailable: deliberate test fixture.' } }));
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(source);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Basic review · processed in this browser', exact: true })).toBeFocused();
  const confirmed = page.getByRole('region', { name: 'Confirmed findings', exact: true });
  const listing = confirmed.locator('.finding-card').filter({ hasText: 'Members can list seeds.' }).locator('textarea');
  const approval = confirmed.locator('.finding-card').filter({ hasText: 'Some listings need approval.' }).locator('textarea');
  const requirementId = await approval.getAttribute('id');
  await listing.fill(edit);
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  const before = await page.evaluate(() => navigator.clipboard.readText());
  await expect(page.locator('.priority-decision .scenario-input')).toHaveValue('Which listings need approval?');
  await page.getByRole('button', { name: 'Add client reply', exact: true }).click();
  await page.getByLabel('Client reply for question 1', { exact: true }).fill(reply);
  await page.getByRole('button', { name: 'Preview change', exact: true }).click();
  await expect(page.locator('.before-after')).toContainText('BEFORE · Confirmed');
  await expect(page.locator('.before-after')).toContainText('Some listings need approval.');
  await expect(approval).toHaveValue('Some listings need approval.');
  await page.getByRole('button', { name: 'Back to reply', exact: true }).click();
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(before);
  await page.getByRole('button', { name: 'Preview change', exact: true }).click();
  await page.getByRole('button', { name: 'Approve & apply', exact: true }).click();
  const changed = page.locator('.just-approved'); await expect(changed).toBeFocused();
  await expect(changed).toHaveAttribute('id', `finding-${requirementId}`);
  await expect(confirmed.locator('.finding-card')).toHaveCount(3);
  await expect(page.locator('.brief-counts')).toContainText('3 confirmed');
  await expect(page.locator('#questions-tab .tab-count')).toHaveText('0');
  await expect(changed.locator('textarea')).toHaveValue(reply);
  await expect(changed.locator('blockquote')).toContainText('Some listings need approval.');
  await expect(listing).toHaveValue(edit);
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const checklist = copied.split(/\r?\n/).filter(line => line.startsWith('[ ] '));
  expect(checklist).toHaveLength(3);
  expect(checklist.filter(line => /listings.*approval/i.test(line))).toEqual([`[ ] ${reply}`]);
  for (const text of [edit, `Client reply: “${reply}”`, 'Original quote: “Some listings need approval.”', 'Change approved by reviewer.']) expect(copied).toContain(text);
  expect(checklist.some(line => /delivery tracking/.test(line))).toBe(false);
  await expect(page.getByRole('region', { name: 'Deferred findings', exact: true })).toContainText('delivery tracking');
  await page.getByRole('tab', { name: /Client questions/ }).click();
  await expect(page.getByText('Clarification approved', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('separate requirements sharing a quote stay separate when only the approval criterion is resolved', async ({ page }) => {
  const quote = 'Some listings need approval and a safety label.';
  const fact = { quote, reasoning: 'Source requirement.', verification: 'exact' as const, category: 'confirmed' as const, question: null };
  const fixture: Brief = { title: 'Listings', summary: quote, source: quote, mode: 'live', model: 'mocked-relationship-fixture', findings: [
    { ...fact, id: 'approval', text: 'Some listings need approval.' },
    { ...fact, id: 'label', text: 'Some listings need a safety label.' },
    { ...fact, id: 'criterion', category: 'unclear', text: 'Clarify which listings need approval.', requirementId: 'approval', question: { kind: 'direct', scenario: 'Which listings need approval?', options: [] } },
  ] };
  await page.route('**/api/analyze', route => route.fulfill({ json: fixture }));
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(quote);
  await page.getByRole('button', { name: 'Review request', exact: true }).click(); await acceptLiveCandidate(page);
  await page.getByRole('button', { name: 'Add client reply', exact: true }).click();
  await page.getByLabel('Client reply for question 1', { exact: true }).fill(reply);
  await page.getByRole('button', { name: 'Preview change', exact: true }).click();
  await page.getByRole('button', { name: 'Approve & apply', exact: true }).click();
  await expect(page.locator('#approval')).toHaveValue(reply);
  await expect(page.locator('#label')).toHaveValue('Some listings need a safety label.');
  await expect(page.getByRole('region', { name: 'Confirmed findings', exact: true }).locator('.finding-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  const checklist = (await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/).filter(line => line.startsWith('[ ] '));
  expect(checklist).toEqual([`[ ] ${reply}`, '[ ] Some listings need a safety label.']);
});
