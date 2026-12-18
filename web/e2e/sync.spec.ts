import { expect, test, type Page } from '@playwright/test';

import { openTab, signIn } from './helpers';

/** Opens Settings through the in-app navigation (works offline). */
async function openSettings(page: Page) {
  await openTab(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
}

test('an entry edited offline reaches a second device once back online', async ({ browser }) => {
  // Device A writes an entry with a title and bold text.
  const deviceA = await browser.newContext();
  const a = await signIn(deviceA);
  await a.getByRole('link', { name: 'New entry' }).click();
  await a.getByLabel('Title').fill('Two devices');
  const body = a.locator('.journal-prose');
  await body.click();
  await a.keyboard.press('Control+b');
  await a.keyboard.type('Bold start');
  await a.keyboard.press('Control+b');
  await a.keyboard.type(' then plain.');
  await expect(a.getByRole('status').filter({ hasText: 'Saved on this device' })).toBeVisible();

  // Let it sync, then go offline and edit.
  await openSettings(a);
  await a.getByRole('button', { name: 'Sync now' }).click();
  await expect(a.getByText('Up to date')).toBeVisible();
  await expect(a.getByText(/waiting to sync/)).toHaveCount(0);
  await openTab(a, 'Journal');
  await a.getByRole('link', { name: /Two devices/ }).click();
  await deviceA.setOffline(true);
  await a.locator('.journal-prose').click();
  await a.keyboard.press('Control+End');
  await a.keyboard.type(' Written offline.');
  await expect(a.getByRole('status').filter({ hasText: 'Saved on this device' })).toBeVisible();
  await openSettings(a);
  await expect(a.getByText(/1 change waiting to sync/)).toBeVisible();

  // Back online: the change goes up.
  await deviceA.setOffline(false);
  await expect(a.getByText('Up to date')).toBeVisible();
  await expect(a.getByText(/waiting to sync/)).toHaveCount(0);

  // Device B: fresh browser storage, same account.
  const deviceB = await browser.newContext();
  const b = await signIn(deviceB);
  await openTab(b, 'Journal');
  await b.getByRole('link', { name: /Two devices/ }).click();
  const text = b.locator('.journal-prose');
  await expect(text).toContainText('Bold start then plain. Written offline.');
  await expect(text.locator('strong')).toHaveText('Bold start');

  await deviceA.close();
  await deviceB.close();
});
