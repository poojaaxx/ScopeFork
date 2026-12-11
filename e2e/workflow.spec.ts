import { test, expect } from '@playwright/test';
import { workshopPreview, workshopRequest } from '../lib/sample';
import { acceptLiveCandidate } from './helpers';

test('workshop preview: evidence, edit, reply preview, approve and copy', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore a sample draft' }).click();
  await page.screenshot({ path: 'artifacts/desktop-review.png', fullPage: true });
  await expect(page.getByText('Fixed sample data, not live model analysis.')).toBeVisible();
  const confirmed = page.getByRole('region', { name: 'Confirmed findings', exact: true });
  await expect(confirmed.locator('.finding-card')).toHaveCount(3);
  await expect(page.getByRole('region', { name: 'Deferred findings', exact: true })).toContainText('after launch');
  await expect(confirmed).not.toContainText('automatically');
  await expect(page.locator('.source-words mark')).toHaveText('People should be able to join a waiting list if it fills up.');
  const capacity = confirmed.locator('textarea').nth(1);
  await capacity.fill('Workshop capacity: 20 seats, as agreed.');
  await expect(page.locator('.source-words mark')).toHaveText('There are 20 places.');
  await page.getByLabel('Brief title', { exact: true }).fill('Edited workshop brief');
  await page.getByLabel('Overview').fill('Edited overview to preserve.');
  await page.getByRole('textbox', { name: 'Scenario question' }).fill('A seat becomes available. How should we offer it?');
  await page.getByRole('button', { name: 'Copy questions', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('A seat becomes available.');
  const reply = 'Invite the first person and confirm their place only after they accept.';
  await page.getByRole('button', { name: 'Add client reply', exact: true }).click();
  await page.getByRole('textbox', { name: 'Client reply for question 1' }).fill(reply);
  await page.getByRole('button', { name: 'Preview change', exact: true }).click();
  await expect(page.getByText('BEFORE · Unclear', { exact: true })).toBeVisible();
  await expect(page.getByText('AFTER · CONFIRMED', { exact: true })).toBeVisible();
  await expect(confirmed.locator('.finding-card')).toHaveCount(3);
  await page.getByRole('tab', { name: /Client questions/ }).click();
  await expect(page.getByRole('textbox', { name: 'Client reply for question 1' })).toHaveValue(reply);
  await expect(page.getByText('PROPOSED CHANGE · NOT APPLIED')).toBeVisible();
  await page.getByLabel('Proposed checklist wording').fill('Offer an invitation to the first person; confirm only after acceptance.');
  await page.getByRole('button', { name: 'Approve & apply' }).click();
  await expect(page.getByText('Updated checklist item', { exact: true })).toBeVisible();
  await expect(page.locator('.just-approved')).toBeFocused();
  await expect(confirmed.locator('.finding-card')).toHaveCount(4);
  await expect(capacity).toHaveValue('Workshop capacity: 20 seats, as agreed.');
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().click();
  await expect(page.getByRole('status')).toContainText('Brief copied with your latest edits.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const text of [reply, 'Workshop capacity: 20 seats, as agreed.', 'Edited workshop brief', 'Edited overview to preserve.', 'Offer an invitation', workshopRequest]) expect(copied).toContain(text);
  await page.getByRole('tab', { name: /Client questions/ }).click();
  await expect(page.getByText('DIRECT QUESTION 02')).toBeVisible();
  await expect(page.getByLabel('Client question', { exact: true })).toBeVisible();
});

test('blank input, provider failure and successful retry preserve request (mocked API)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await expect(page.locator('.error[role="alert"]')).toContainText('Paste a client request');
  await page.getByLabel('Client request', { exact: true }).fill(workshopRequest);
  let calls = 0;
  await page.route('**/api/analyze', async route => {
    calls++;
    if (calls === 1) await route.fulfill({ status: 502, json: { error: 'Provider unavailable. Retry.' } });
    else await route.fulfill({ json: workshopPreview() });
  });
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await expect(page.locator('.error[role="alert"]')).toContainText('Provider unavailable');
  await expect(page.getByLabel('Client request', { exact: true })).toHaveValue(workshopRequest);
  await page.getByRole('button', { name: 'Retry analysis' }).click();
  await acceptLiveCandidate(page);
  await expect(page.getByLabel('Brief title', { exact: true })).toHaveValue('Workshop booking page');
  expect(calls).toBe(2);
});

test('already-settled decision and portfolio UI using mocked API fixtures', async ({ page }) => {
  const settled = workshopPreview();
  settled.source += ' Invite the first person and confirm their place only after they accept.';
  settled.findings[3].question = null; settled.findings[3].category = 'confirmed';
  settled.findings[3].text = 'Invite first, confirm only after acceptance.';
  await page.route('**/api/analyze', route => route.fulfill({ json: settled }));
  await page.goto('/'); await page.getByLabel('Client request', { exact: true }).fill(settled.source);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await acceptLiveCandidate(page);
  await expect(page.getByLabel('Scenario question', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Confirmed findings', exact: true }).locator('.finding-card')).toHaveCount(4);
  await page.unroute('**/api/analyze');
  const portfolio = { ...settled, title: 'Portfolio website', source: 'Build a modern portfolio website quickly. I’ll supply the photos.', findings: [
    { ...settled.findings[0], id: 'p1', text: 'Build a portfolio website.', quote: 'portfolio website' },
    { ...settled.findings[1], id: 'p2', text: 'Client supplies the photos.', quote: 'I’ll supply the photos.' },
    { ...settled.findings[2], id: 'p3', text: 'Clarify what modern means.', category: 'unclear', quote: 'modern' },
    { ...settled.findings[2], id: 'p4', text: 'Clarify the intended timing.', category: 'unclear', quote: 'quickly' },
  ] };
  await page.route('**/api/analyze', route => route.fulfill({ json: portfolio }));
  await page.getByLabel('Client request', { exact: true }).fill(portfolio.source);
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await page.getByRole('button', { name: 'Start fresh' }).click();
  await acceptLiveCandidate(page);
  await expect(page.getByLabel('Brief title', { exact: true })).toHaveValue('Portfolio website');
  const unclear = page.getByRole('region', { name: 'Unclear findings', exact: true });
  await expect(unclear.locator('blockquote')).toHaveCount(2);
  await expect(unclear).toContainText('modern'); await expect(unclear).toContainText('quickly');
  await expect(page.locator('.priority-decision')).toHaveCount(1);
  await expect(page.locator('.priority-decision')).toContainText('No answer or implementation rule has been assumed.');
});

test('mobile document has no horizontal overflow and keeps actions accessible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  await page.getByRole('button', { name: 'Explore a sample draft' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/mobile-review.png', fullPage: true });
  await page.getByRole('button', { name: 'Copy brief', exact: true }).first().scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Copy brief', exact: true }).first()).toBeVisible();
});

test('Groq retry interval disables analysis and preserves input (mocked API)', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.privacy').first()).toContainText('Groq');
  await page.getByLabel('Client request', { exact: true }).fill(workshopRequest);
  await page.route('**/api/analyze', route => route.fulfill({ status: 429, headers: { 'Retry-After': '3' }, json: { code: 'MODEL_RATE_LIMITED', retryAfterSeconds: 3, error: 'Groq rate limited this request. Wait 3 seconds.' } }));
  await page.getByRole('button', { name: 'Review request', exact: true }).click();
  await expect(page.getByRole('button', { name: /Retry live analysis in/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Review request', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Client request', { exact: true })).toHaveValue(workshopRequest);
  await expect(page.getByRole('button', { name: 'Retry live analysis', exact: true })).toBeEnabled({ timeout: 7000 });
  await expect(page.getByLabel('Client request', { exact: true })).toHaveValue(workshopRequest);
});
