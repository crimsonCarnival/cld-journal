import { expect, test } from '@playwright/test';

import { openTab, signIn } from './helpers';

test('"Use this tab" moves the journal between tabs without losing the last edit', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const first = await signIn(context);
  await first.getByRole('link', { name: 'New entry' }).click();
  await first.getByLabel('Title').fill('Moved between tabs');
  await first.locator('.journal-prose').click();
  await first.keyboard.type('Typed just before the takeover.');

  // A second tab of the same browser: the journal is open in the first.
  const second = await context.newPage();
  await second.goto('/');
  await second.getByRole('button', { name: 'Use this tab' }).click();
  await expect(second.getByRole('link', { name: 'New entry' })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Use this tab' })).toBeVisible();

  // The first tab's last keystrokes were written before it let go.
  await openTab(second, 'Journal');
  await second.getByRole('link', { name: /Moved between tabs/ }).click();
  await expect(second.locator('.journal-prose')).toHaveText('Typed just before the takeover.');

  // And back again.
  // The first tab comes back on the entry it had open (no tab bar there).
  await first.getByRole('button', { name: 'Use this tab' }).click();
  await expect(first.getByRole('button', { name: 'Use this tab' })).toHaveCount(0);
  await expect(first.locator('.journal-prose')).toHaveText('Typed just before the takeover.');
  await expect(second.getByRole('button', { name: 'Use this tab' })).toBeVisible();

  await context.close();
});
