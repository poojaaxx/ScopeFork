import { test, expect } from '@playwright/test';
import { workshopPreview, workshopRequest } from '../lib/sample';

const source = 'Employees can reserve shared equipment. Some reservations need approval.';
const rateLimit = { status: 429, headers: { 'Retry-After': '600' }, json: { code: 'MODEL_RATE_LIMITED', retryAfterSeconds: 1, error: 'Groq is busy.' } };

test('forced 429: actual-input mobile basic review resolves, approves, edits and copies without waiting', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let calls = 0;
  await page.route('**/api/analyze', route => { calls++; expect(route.request().postDataJSON().request).toBe(source); return route.fulfill(rateLimit); });
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(source);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Basic review · processed in this browser', exact: true });
  await expect(heading).toBeFocused(); await expect(heading).toBeInViewport();
  await expect(page.getByText('Live analysis is temporarily busy. You can review and edit your request below.')).toBeInViewport();
  await expect(page.getByRole('button', { name: /Retry live analysis in/ })).toBeInViewport();
  await expect(page.getByRole('button', { name: /Retry live analysis in/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Retry live analysis in/ })).toContainText(/59\d|600/);
  await expect(page.getByLabel('Client request', { exact: true })).toHaveValue(source);
  await expect(page.locator('.priority-decision .scenario-input')).toHaveValue('Which reservations need approval?');
  await expect(page.locator('.priority-decision blockquote')).toContainText('Some reservations need approval.');
  await expect(page.locator('.source-words mark')).toHaveText('Some reservations need approval.');
  await page.screenshot({ path: 'artifacts/basic-429-mobile.png', fullPage: true });
  const confirmed = page.getByRole('region', { name: 'Confirmed findings', exact: true });
  const reply = 'Only reservations taking equipment off site need approval.';
  await page.getByRole('button', { name: 'Add client reply', exact: true }).click();
  await page.getByLabel('Client reply for question 1', { exact: true }).fill(reply);
  await page.getByRole('button', { name: 'Preview change', exact: true }).click();
  await expect(confirmed.locator('.finding-card')).toHaveCount(2);
  await expect(page.getByLabel('Proposed checklist wording')).toBeFocused();
  await page.getByLabel('Proposed checklist wording').fill('Require approval for off-site equipment reservations only.');
  await page.getByRole('button', { name: 'Approve & apply', exact: true }).click();
  await expect(page.locator('.just-approved')).toBeFocused();
  await expect(confirmed.locator('.finding-card')).toHaveCount(2);
  await confirmed.locator('textarea').first().fill('Employees can reserve shared equipment, wording reviewed.');
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const text of [source, reply, 'Require approval for off-site equipment reservations only.', 'Employees can reserve shared equipment, wording reviewed.', 'Original quote: “Some reservations need approval.”', 'Basic review · processed in this browser']) expect(copied).toContain(text);
  expect(copied).not.toContain('WORKSHOP PREVIEW'); expect(copied).not.toContain('Model-assisted');
  await expect(page.getByRole('status').filter({ hasText: 'Brief copied with your latest edits.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(calls).toBe(1);
});

test('forced 429: unseen domain and settled workshop use their own evidence and scope', async ({ page }) => {
  await page.route('**/api/analyze', route => route.fulfill(rateLimit));
  await page.goto('/');
  await page.getByLabel('Client request', { exact: true }).fill('Create a donation form. Some donations require a receipt. Add recurring donations after launch.');
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await expect(page.locator('.priority-decision .scenario-input')).toHaveValue('Which donations require a receipt?');
  await expect(page.getByRole('region', { name: 'Deferred findings', exact: true })).toContainText('recurring donations');
  await expect(page.getByRole('region', { name: 'Confirmed findings', exact: true })).not.toContainText('recurring');
  page.once('dialog', dialog => dialog.accept()); await page.reload();
  await page.getByLabel('Client request', { exact: true }).fill(`${workshopRequest} Invite the first person and confirm their place only after they accept.`);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await expect(page.getByText('No open decisions in this draft.', { exact: true })).toBeVisible();
  await expect(page.locator('.priority-decision')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Confirmed findings', exact: true })).toContainText('after they accept');
  await expect(page.getByRole('region', { name: 'Confirmed findings', exact: true })).not.toContainText('online payments');
  await expect(page.getByRole('region', { name: 'Deferred findings', exact: true })).toContainText('online payments');
});

test('live retry keeps an edited basic draft until explicit replacement approval (mocked live result)', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/analyze', route => {
    calls++;
    return route.fulfill(calls === 1 ? { ...rateLimit, headers: { 'Retry-After': '1' } } : { json: { ...workshopPreview(), mode: 'live', model: 'mocked-test-only' } });
  });
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(source);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  const item = page.getByRole('region', { name: 'Confirmed findings', exact: true }).locator('textarea').first();
  await item.fill('Manual equipment edit to keep.');
  await page.getByRole('button', { name: 'Retry live analysis', exact: true }).click({ timeout: 8000 });
  await expect(page.getByRole('dialog')).not.toBeVisible(); await expect(item).toHaveValue('Manual equipment edit to keep.');
  await page.getByRole('button', { name: 'Inspect live review', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(item).toHaveValue('Manual equipment edit to keep.');
  await page.getByRole('button', { name: 'Inspect live review', exact: true }).click();
  await page.getByRole('button', { name: 'Replace with live draft', exact: true }).click();
  await expect(page.locator('.mode-banner.live')).toContainText('mocked-test-only'); expect(calls).toBe(2);
});

test('another 429 never regenerates or erases the edited basic draft', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/analyze', route => { calls++; return route.fulfill({ ...rateLimit, headers: { 'Retry-After': '1' } }); });
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(source);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  const item = page.getByRole('region', { name: 'Confirmed findings', exact: true }).locator('textarea').first();
  await item.fill('Manual equipment edit to keep.');
  await page.getByRole('button', { name: 'Retry live analysis', exact: true }).click({ timeout: 8000 });
  await expect.poll(() => calls).toBe(2); await expect(item).toHaveValue('Manual equipment edit to keep.');
  await expect(page.getByRole('heading', { name: 'Basic review · processed in this browser', exact: true })).toBeVisible();
});
