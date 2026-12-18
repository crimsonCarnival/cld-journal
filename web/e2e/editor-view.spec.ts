import { expect, test } from '@playwright/test';

import { signIn } from './helpers';

test('the editor is its own view, and closing it shows the entry in the list', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await signIn(context);
  await page.getByRole('link', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Separate view');

  // Even on a wide window, the journal list is not beside the editor.
  await expect(page.getByRole('heading', { name: 'Journal', exact: true })).toHaveCount(0);

  // Closed right away, before the autosave delay: the list must still show it.
  await page.getByRole('link', { name: 'Close' }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByRole('link', { name: /Separate view/ })).toBeVisible();

  await context.close();
});
