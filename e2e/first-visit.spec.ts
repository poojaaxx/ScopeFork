import { expect, test } from '@playwright/test';
import { workshopPreview, workshopRequest } from '../lib/sample';
import { acceptLiveCandidate } from './helpers';

test('one-click live entry uses the example and keeps a typed request safe (mocked provider)', async ({ page }) => {
  const own = 'Employees can book shared equipment. Some bookings need approval.';
  const submitted: string[] = [];
  await page.route('**/api/analyze', async route => { submitted.push(route.request().postDataJSON().request); await route.fulfill({ json: workshopPreview() }); });
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(own);
  await expect(page.locator('.privacy').first()).toContainText('Groq');
  await page.getByRole('button', { name: 'Try workshop example', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Basic review · processed in this browser', exact: true })).toBeVisible();
  await acceptLiveCandidate(page);
  await expect(page.getByLabel('Brief title')).toHaveValue('Workshop booking page');
  expect(submitted).toEqual([workshopRequest]);
  await expect(page.getByLabel('Client request', { exact: true })).toHaveValue(own);
  await expect(page.locator('.draft-panel')).toBeFocused();
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await page.getByRole('button', { name: 'Start fresh', exact: true }).click();
  await expect.poll(() => submitted.length).toBe(2); expect(submitted[1]).toBe(own);
});

test('an unclear survivor with a filtered question remains actionable and copyable (regression fixture)', async ({ page }) => {
  const brief = workshopPreview(); brief.findings = [brief.findings[1], { ...brief.findings[3], question: null }];
  await page.route('**/api/analyze', route => route.fulfill({ json: brief }));
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(workshopRequest);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await acceptLiveCandidate(page);
  await expect(page.getByRole('region', { name: 'Unclear findings' })).toContainText('opened place');
  await expect(page.getByRole('tab', { name: /Client questions/ })).toContainText('1');
  await expect(page.locator('.priority-decision')).toContainText('opened place');
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Open question:');
  await page.getByRole('tab', { name: /Client questions/ }).click();
  await expect(page.getByLabel('Client question', { exact: true })).toHaveValue(/opened place/);
  await expect(page.getByText('Check the Missing section', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy questions', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('opened place');
});

for (const empty of [false, true]) test(`${empty ? 'empty' : 'fully settled'} draft has an honest next action and no empty-section redirect`, async ({ page }) => {
  const brief = workshopPreview(); brief.findings = empty ? [] : brief.findings.filter(item => item.category === 'confirmed');
  await page.route('**/api/analyze', route => route.fulfill({ json: brief }));
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(workshopRequest);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await acceptLiveCandidate(page);
  await expect(page.getByText(empty ? 'No findings in this draft.' : 'No open decisions in this draft.')).toBeVisible();
  await page.getByRole('tab', { name: /Client questions/ }).click();
  await expect(page.getByRole('button', { name: 'Copy questions', exact: true })).toHaveCount(0);
  await expect(page.getByText('Check the Missing section', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(workshopRequest);
  if (empty) { await page.getByRole('button', { name: 'Edit request', exact: true }).click(); await expect(page.getByLabel('Client request', { exact: true })).toBeFocused(); }
});

test('provider failure leaves fixed preview available without replacing the typed request', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/analyze', route => { calls++; return route.fulfill({ status: 503, json: { error: 'Groq is unavailable for this test.' } }); });
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill('My original project request.');
  await page.getByRole('button', { name: 'Try workshop example', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Groq is unavailable' })).toBeVisible();
  await expect(page.getByLabel('Client request', { exact: true })).toHaveValue('My original project request.');
  await expect(page.getByRole('button', { name: 'Retry analysis', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Explore a sample draft' }).click();
  await page.getByRole('button', { name: 'Start fresh', exact: true }).click();
  await expect(page.locator('.mode-banner.sample')).toContainText('not live model analysis');
  await expect(page.getByLabel('Client request', { exact: true })).toHaveValue('My original project request.'); expect(calls).toBe(1);
});

test('keyboard controls connect source, tabs, reply, preview and exact changed item', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Explore a sample draft' }).click();
  await expect(page.locator('.draft-panel')).toBeFocused();
  await page.keyboard.press('Tab'); await expect(page.getByRole('tab', { name: 'Draft brief', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight'); await expect(page.getByRole('tab', { name: /Client questions/ })).toBeFocused();
  await page.keyboard.press('ArrowLeft'); await expect(page.getByRole('tab', { name: 'Draft brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  const add = page.getByRole('button', { name: 'Add client reply', exact: true }); await add.focus(); await page.keyboard.press('Enter');
  const reply = page.getByLabel('Client reply for question 1', { exact: true }); await expect(reply).toBeFocused();
  await reply.fill('Invite first and wait for acceptance.');
  await page.getByRole('button', { name: 'Preview change', exact: true }).focus(); await page.keyboard.press('Enter');
  await expect(page.getByLabel('Proposed checklist wording')).toBeFocused();
  await page.getByRole('button', { name: 'Approve & apply', exact: true }).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.just-approved')).toBeFocused();
  await expect(page.locator('.just-approved')).toContainText('Invite first and wait for acceptance.');
});
