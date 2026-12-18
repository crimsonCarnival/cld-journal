import { expect, test } from '@playwright/test';

import { openTab, signIn } from './helpers';

test('the journal reloads offline once it has been opened online', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await signIn(context);
  await page.getByRole('link', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Read on the train');
  await expect(page.getByRole('status').filter({ hasText: 'Saved on this device' })).toBeVisible();
  await page.getByRole('link', { name: 'Close' }).click();
  await expect(page).toHaveURL(/\/journal$/);

  // The service worker takes over this page; one online load caches it.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(page.getByRole('link', { name: /Read on the train/ })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('link', { name: /Read on the train/ })).toBeVisible();

  // A screen never loaded from the server still opens: any cached page of
  // the app routes on the client.
  await page.goto('/calendar');
  await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible();

  // Signing out drops the cached pages with the journal.
  await context.setOffline(false);
  await openTab(page, 'Settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    let pages = 0;
    for (const name of names.filter((n) => n.startsWith('journal-pages'))) {
      pages += (await (await caches.open(name)).keys()).length;
    }
    return pages;
  });
  expect(cached).toBe(0);

  await context.close();
});
