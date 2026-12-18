import { expect, type BrowserContext, type Page } from '@playwright/test';

const credentials = () => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) throw new Error('E2E: global setup did not run.');
  return { email, password };
};

export async function signIn(context: BrowserContext): Promise<Page> {
  const { email, password } = credentials();
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'New entry' })).toBeVisible();
  return page;
}

/** In-app navigation (works offline): no server round trip. */
export async function openTab(page: Page, name: 'Journal' | 'Calendar' | 'Search' | 'Settings') {
  await page.getByRole('navigation').getByRole('link', { name }).first().click();
}
