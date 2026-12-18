import { expect, test, type Page } from '@playwright/test';

import { openTab, signIn } from './helpers';

const lockHeading = (page: Page) => page.getByRole('heading', { name: 'Your journal is locked' });
const settingsHeading = (page: Page) => page.getByRole('heading', { name: 'Journal lock' });

test('the journal lock opens with the passcode, fingerprint, or the account password', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await signIn(context);
  // A built-in authenticator that verifies the user, like Windows Hello.
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });

  await openTab(page, 'Settings');
  await page.getByRole('link', { name: 'Journal lock' }).click();
  await page.getByLabel('Passcode', { exact: true }).fill('2468');
  await page.getByLabel('Repeat the passcode').fill('2469');
  await page.getByRole('button', { name: 'Turn on the lock' }).click();
  await expect(page.getByText('The passcodes do not match.')).toBeVisible();
  await page.getByLabel('Repeat the passcode').fill('2468');
  await page.getByRole('button', { name: 'Turn on the lock' }).click();
  await expect(page.getByText('The lock is on in this browser.')).toBeVisible();

  const biometric = page.getByRole('switch', { name: /Unlock with fingerprint or face/ });
  await biometric.click();
  await expect(biometric).toHaveAttribute('aria-checked', 'true');

  // A reload locks, and the journal behind it cannot be reached.
  await page.reload();
  await expect(lockHeading(page)).toBeVisible();
  await expect(settingsHeading(page)).toHaveCount(0);
  await page.getByLabel('Passcode', { exact: true }).fill('1111');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('That passcode is not correct.')).toBeVisible();
  await page.getByLabel('Passcode', { exact: true }).fill('2468');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(lockHeading(page)).toHaveCount(0);
  await expect(settingsHeading(page)).toBeVisible();

  // Fingerprint or face.
  await page.reload();
  await expect(lockHeading(page)).toBeVisible();
  await page.getByRole('button', { name: 'Use fingerprint or face' }).click();
  await expect(settingsHeading(page)).toBeVisible();

  // Forgot the passcode: the account password turns the lock off.
  await page.reload();
  await page.getByRole('button', { name: 'Forgot the passcode?' }).click();
  await page.getByLabel('Account password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Turn off the lock' }).click();
  await expect(settingsHeading(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn on the lock' })).toBeVisible();

  await page.reload();
  await expect(settingsHeading(page)).toBeVisible();
  await expect(lockHeading(page)).toHaveCount(0);

  await context.close();
});
