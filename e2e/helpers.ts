import { type Page } from '@playwright/test';

// Server fixtures are candidates now; every replacement follows the real UI.
export async function acceptLiveCandidate(page: Page) {
  await page.getByRole('button', { name: 'Inspect live review', exact: true }).click();
  await page.getByRole('button', { name: 'Replace with live draft', exact: true }).click();
}
