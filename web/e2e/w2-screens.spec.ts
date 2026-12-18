import { expect, test } from '@playwright/test';

import { openTab, signIn } from './helpers';

test('calendar day entry with mood and tag, then search, tags, trash', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await signIn(context);

  // Calendar: a new entry for the selected day carries the date along.
  await openTab(page, 'Calendar');
  await page.getByRole('link', { name: 'New entry for this day' }).click();
  await expect(page).toHaveURL(/\/entry\/new\?date=\d{4}-\d{2}-\d{2}$/);
  await page.getByLabel('Title').fill('Lakeside walk');

  // Details: mood and a new tag.
  await page.getByRole('button', { name: 'Mood, emotions and tags' }).click();
  await page.getByRole('radio', { name: 'Positive', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Positive', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByLabel('Add a tag').fill('outdoors');
  await page.getByLabel('Add a tag').press('Enter');
  await expect(page.getByRole('button', { name: 'Remove tag outdoors' })).toBeVisible();
  await page.getByRole('link', { name: 'Close' }).click();

  // The calendar day lists it.
  await openTab(page, 'Calendar');
  await expect(page.getByRole('link', { name: /Lakeside walk/ })).toBeVisible();

  // Search finds it by its tag.
  await openTab(page, 'Search');
  await page.getByLabel('Search your journal').fill('outdoors');
  await expect(page.getByRole('link', { name: /Lakeside walk/ })).toBeVisible();

  // Tag manager: rename.
  await openTab(page, 'Settings');
  await page.getByRole('link', { name: 'Manage tags' }).click();
  await page.getByRole('button', { name: 'Rename: outdoors' }).click();
  await page.getByLabel('New name for outdoors').fill('nature');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('#nature')).toBeVisible();

  // Trash: move, restore, move again, delete forever.
  await openTab(page, 'Journal');
  await page.getByRole('link', { name: /Lakeside walk/ }).click();
  await page.getByRole('button', { name: 'Move to trash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move to trash' }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByRole('link', { name: /Lakeside walk/ })).toHaveCount(0);

  await openTab(page, 'Settings');
  await page.getByRole('link', { name: 'Trash', exact: true }).click();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();
  await openTab(page, 'Journal');
  await expect(page.getByRole('link', { name: /Lakeside walk/ })).toBeVisible();

  await page.getByRole('link', { name: /Lakeside walk/ }).click();
  await page.getByRole('button', { name: 'Move to trash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move to trash' }).click();
  await openTab(page, 'Settings');
  await page.getByRole('link', { name: 'Trash', exact: true }).click();
  await page.getByRole('button', { name: 'Delete forever' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
  await expect(page.getByText('Trash is empty.')).toBeVisible();

  // Mood history opens (too few moods for a distribution yet).
  await openTab(page, 'Settings');
  await page.getByRole('link', { name: 'Mood history' }).click();
  await expect(page.getByText(/Mood patterns appear here/)).toBeVisible();

  await context.close();
});
