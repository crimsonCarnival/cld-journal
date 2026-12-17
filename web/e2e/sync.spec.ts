import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const credentials = () => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error('E2E: global setup did not run.');
  return { email, password };
};

async function signIn(context: BrowserContext): Promise<Page> {
  const { email, password } = credentials();
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'New entry' })).toBeVisible();
  return page;
}

/** Opens Settings through the in-app navigation (works offline). */
async function openSettings(page: Page) {
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).first().click();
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
  await a.getByRole('navigation').getByRole('link', { name: 'Journal' }).first().click();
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
  await b.getByRole('navigation').getByRole('link', { name: 'Journal' }).first().click();
  await b.getByRole('link', { name: /Two devices/ }).click();
  const text = b.locator('.journal-prose');
  await expect(text).toContainText('Bold start then plain. Written offline.');
  await expect(text.locator('strong')).toHaveText('Bold start');

  await deviceA.close();
  await deviceB.close();
});
