import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

import { openTab, signIn } from './helpers';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

async function syncNow(page: Page) {
  await openTab(page, 'Settings');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByText('Up to date')).toBeVisible();
  await expect(page.getByText(/waiting to sync/)).toHaveCount(0);
  await openTab(page, 'Journal');
}

/** Picks a file through the Add dialog. */
async function add(page: Page, option: string, file: string) {
  await page.getByRole('button', { name: 'Add to this entry' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('dialog', { name: 'Add to this entry' })
    .getByRole('button', { name: option })
    .click();
  await (await chooser).setFiles(fixture(file));
}

test('photos and files reach a second device and can be removed', async ({ browser }) => {
  const deviceA = await browser.newContext();
  const a = await signIn(deviceA);
  await a.getByRole('link', { name: 'New entry' }).click();
  await a.getByLabel('Title').fill('Trip');
  await a.locator('.journal-prose').click();
  await a.keyboard.type('The beach at noon.');

  // A link through the app's own dialog, never window.prompt.
  a.on('dialog', () => {
    throw new Error('A browser dialog was opened.');
  });
  await a.keyboard.press('Shift+Home');
  await a.getByRole('button', { name: 'Link' }).click();
  const linkDialog = a.getByRole('dialog', { name: 'Add a link' });
  await linkDialog.getByLabel('Address').fill('example.com');
  await linkDialog.getByRole('button', { name: 'Save' }).click();
  await expect(a.locator('.journal-prose a[href="https://example.com"]')).toBeVisible();
  await a.keyboard.press('End');
  await a.keyboard.press('Enter');

  await add(a, 'Photo in the text', 'photo.png');
  await expect(a.locator('.journal-prose figure img[src^="blob:"]')).toBeVisible();
  await add(a, 'Add a file', 'notes.txt');
  const strip = a.getByRole('region', { name: 'Files' });
  await expect(strip.getByRole('button', { name: /^Open / })).toHaveCount(2);

  await syncNow(a);

  // Device B downloads both on demand.
  const deviceB = await browser.newContext();
  const b = await signIn(deviceB);
  await b.getByRole('link', { name: /Trip/ }).click();
  await expect(b.locator('.journal-prose figure img[src^="blob:"]')).toBeVisible();
  const stripB = b.getByRole('region', { name: 'Files' });
  await expect(stripB.getByRole('button', { name: /^Open / })).toHaveCount(2);

  // The photo viewer, then remove the photo: the text loses it too.
  await b.locator('.journal-prose figure button').click();
  const viewer = b.getByRole('dialog', { name: 'photo.png' });
  await expect(viewer.locator('img[src^="blob:"]')).toBeVisible();
  await viewer.getByRole('button', { name: 'Remove photo.png' }).click();
  await b
    .getByRole('dialog', { name: 'Remove this file?' })
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect(b.locator('.journal-prose figure')).toHaveCount(0);
  await expect(stripB.getByRole('button', { name: /^Open / })).toHaveCount(1);
  await syncNow(b);

  // Device A sees the removal after its next sync.
  await syncNow(a);
  await a.getByRole('link', { name: /Trip/ }).click();
  await expect(a.locator('.journal-prose figure')).toHaveCount(0);
  await expect(
    a.getByRole('region', { name: 'Files' }).getByRole('button', { name: /^Open / }),
  ).toHaveCount(1);

  await deviceA.close();
  await deviceB.close();
});
