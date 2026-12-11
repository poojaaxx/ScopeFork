import { expect, test } from '@playwright/test';
import { basicReview } from '../lib/basic-review';
import { workshopRequest } from '../lib/sample';

const equipment = 'Employees can reserve shared equipment. Some reservations need approval.';
function gate() { let release!: () => void; const promise = new Promise<void>(resolve => { release = resolve; }); return { promise, release }; }
const candidate = (source: string) => ({ ...basicReview(source), title: 'Live candidate from mocked provider', mode: 'live', model: 'mocked-test-only' });
const busy = { status: 429, headers: { 'Retry-After': '600' }, json: { code: 'MODEL_RATE_LIMITED', retryAfterSeconds: 600, error: 'Groq is busy.' } };

for (const outcome of ['success', '429'] as const) test(`held response: finish edit → answer → approve → copy before delayed ${outcome}`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = gate(); let requests = 0; let released = false;
  await page.route('**/api/analyze', async route => { requests++; await response.promise; await route.fulfill(outcome === '429' ? busy : { json: candidate(equipment) }); });
  try {
    await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(equipment);
    await page.getByRole('button', { name: 'Review request', exact: true }).click();
    const heading = page.getByRole('heading', { name: 'Basic review · processed in this browser', exact: true });
    await expect(heading).toBeFocused(); await expect(heading).toBeInViewport();
    await expect(page.getByText('Live analysis is running in the background. You can edit, answer and copy now.')).toBeInViewport();
    const confirmed = page.getByRole('region', { name: 'Confirmed findings', exact: true });
    const manual = confirmed.locator('textarea').first();
    const id = await manual.getAttribute('id');
    await manual.fill('Equipment reservations, wording edited while Groq is pending.');
    await expect(page.locator('.source-words mark')).toHaveText('Employees can reserve shared equipment.');
    await expect(page.locator('.priority-decision .scenario-input')).toHaveValue('Which reservations need approval?');
    await page.getByRole('button', { name: 'Add client reply', exact: true }).click();
    const reply = 'Only off-site reservations need approval.';
    await page.getByLabel('Client reply for question 1', { exact: true }).fill(reply);
    await page.getByRole('button', { name: 'Preview change', exact: true }).click();
    await expect(confirmed.locator('.finding-card')).toHaveCount(2);
    await page.getByRole('button', { name: 'Approve & apply', exact: true }).click();
    await expect(page.locator('.just-approved')).toBeFocused();
    await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    for (const text of ['Equipment reservations, wording edited while Groq is pending.', reply, equipment, 'Original quote: “Some reservations need approval.”', 'Basic review · processed in this browser']) expect(copied).toContain(text);
    expect(released).toBe(false); expect(requests).toBe(1);
    await manual.focus();
    released = true; response.release();
    if (outcome === 'success') {
      await expect(page.getByText('Live review ready', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).not.toBeVisible();
    } else {
      await expect(page.getByRole('button', { name: /Retry live analysis in/ })).toBeDisabled();
      await expect(page.getByText('Live analysis is temporarily busy. You can review and edit your request below.')).toBeVisible();
    }
    await expect(manual).toBeFocused(); await expect(manual).toBeInViewport();
    await expect(manual).toHaveAttribute('id', id!);
    await expect(manual).toHaveValue('Equipment reservations, wording edited while Groq is pending.');
    await expect(page.locator('.just-approved')).toContainText(reply);
    await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(copied);
    if (outcome === 'success') {
      await page.getByRole('button', { name: 'Inspect live review', exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText('Live candidate from mocked provider');
      await expect(page.getByRole('dialog')).toContainText('Some reservations need approval.');
      await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await expect(manual).toHaveValue('Equipment reservations, wording edited while Groq is pending.');
      await page.getByRole('button', { name: 'Inspect live review', exact: true }).click();
      await page.getByRole('button', { name: 'Replace with live draft', exact: true }).click();
      await expect(page.locator('.mode-banner.live')).toContainText('mocked-test-only');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { response.release(); }
});

for (const stale of ['success', '429'] as const) test(`late ${stale} from an older request cannot change a newer draft or its pending state`, async ({ page }) => {
  // Deliberately ignore abort signals to verify request identity, not just fetch cancellation.
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => original(input, String(input).includes('/api/analyze') ? { ...init, signal: undefined } : init);
  });
  const first = gate(), second = gate(); let calls = 0;
  const donations = 'Create a donation form. Some donations require a receipt.';
  await page.route('**/api/analyze', async route => {
    const index = ++calls; await (index === 1 ? first.promise : second.promise);
    await route.fulfill(index === 1 ? stale === '429' ? busy : { json: candidate(equipment) } : { status: 503, json: { error: 'Second request unavailable, fixture only.' } });
  });
  try {
    await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(equipment);
    await page.getByRole('button', { name: 'Review request', exact: true }).click();
    await expect.poll(() => calls).toBe(1);
    await page.getByLabel('Client request', { exact: true }).fill(donations);
    await page.getByRole('button', { name: 'Review request', exact: true }).click();
    await page.getByRole('button', { name: 'Start fresh', exact: true }).click();
    await expect.poll(() => calls).toBe(2);
    await expect(page.locator('.priority-decision .scenario-input')).toHaveValue('Which donations require a receipt?');
    const manual = page.getByRole('region', { name: 'Confirmed findings', exact: true }).locator('textarea').first();
    await manual.fill('Donation form, edited after starting a new request.'); await manual.focus();
    const oldResponse = page.waitForResponse(r => r.url().endsWith('/api/analyze') && r.request().postDataJSON().request === equipment);
    first.release(); await oldResponse;
    // Allow the old response JSON and finally handler to run before asserting.
    await page.waitForTimeout(100);
    await expect(manual).toBeFocused(); await expect(manual).toHaveValue('Donation form, edited after starting a new request.');
    await expect(page.getByText('Live analysis is running in the background. You can edit, answer and copy now.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Inspect live review', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Retry live analysis/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
    const copied = await page.evaluate(() => navigator.clipboard.readText()); expect(copied).toContain(donations); expect(copied).not.toContain(equipment);
    second.release(); await expect(page.getByRole('alert').filter({ hasText: 'Second request unavailable' })).toBeVisible();
    await expect(manual).toHaveValue('Donation form, edited after starting a new request.');
  } finally { first.release(); second.release(); }
});

test('one-click workshop renders local evidence before its held response and fixed preview remains separate', async ({ page }) => {
  const response = gate(); let calls = 0;
  await page.route('**/api/analyze', async route => { calls++; expect(route.request().postDataJSON().request).toBe(workshopRequest); await response.promise; await route.fulfill({ json: candidate(workshopRequest) }).catch(() => {}); });
  try {
    await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(equipment);
    await page.getByRole('button', { name: 'Try workshop example', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Basic review · processed in this browser', exact: true })).toBeFocused();
    await expect(page.getByLabel('Client request', { exact: true })).toHaveValue(equipment);
    await expect(page.locator('.source-words')).toHaveText(workshopRequest);
    await expect(page.getByRole('region', { name: 'Deferred findings', exact: true })).toContainText('online payments');
    await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Basic review · processed in this browser');
    expect(calls).toBe(1);
    await page.getByRole('button', { name: 'Explore a sample draft' }).click();
    await page.getByRole('button', { name: 'Start fresh', exact: true }).click();
    response.release();
    await expect(page.locator('.mode-banner.sample')).toContainText('not live model analysis');
    await expect(page.getByRole('button', { name: 'Inspect live review', exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Client request', { exact: true })).toHaveValue(equipment);
  } finally { response.release(); }
});
