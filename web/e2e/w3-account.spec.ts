import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import { TextWriter, Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';

import { openTab, signIn } from './helpers';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

test('export downloads a password-protected zip with the journal and its files', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await signIn(context);
  await page.getByRole('link', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Exported evening');
  await page.getByRole('button', { name: 'Add to this entry' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('dialog', { name: 'Add to this entry' })
    .getByRole('button', { name: 'Add a file' })
    .click();
  await (await chooser).setFiles(fixture('notes.txt'));
  await expect(
    page.getByRole('region', { name: 'Files' }).getByRole('button', { name: /^Open / }),
  ).toHaveCount(1);
  await page.getByRole('link', { name: 'Close' }).click();

  await openTab(page, 'Settings');
  await page.getByRole('link', { name: 'Export journal' }).click();
  const password = 'export-secret-42';
  await page.getByLabel('Password for the zip').fill(password);
  await page.getByLabel('Repeat the password').fill('something else');
  await page.getByRole('button', { name: 'Download the export' }).click();
  await expect(page.getByText('The passwords do not match.')).toBeVisible();

  await page.getByLabel('Repeat the password').fill(password);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the export' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^journal-export-\d{4}-\d{2}-\d{2}\.zip$/);
  await expect(page.getByText(/^Exported \d+ entr/)).toBeVisible();

  const reader = new ZipReader(
    new Uint8ArrayReader(new Uint8Array(await readFile(await file.path()))),
  );
  const entries = await reader.getEntries();
  const find = (suffix: string) => {
    const found = entries.find((e) => e.filename.endsWith(suffix));
    if (!found || found.directory) throw new Error(`missing ${suffix}`);
    expect(found.encrypted).toBe(true);
    return found;
  };
  // Without the password the contents stay closed.
  await expect(find('/journal.json').getData(new TextWriter())).rejects.toThrow();
  const journal = JSON.parse(
    await find('/journal.json').getData(new TextWriter(), { password }),
  ) as { entries: { title: string | null; attachments: { id: string }[] }[] };
  const entry = journal.entries.find((e) => e.title === 'Exported evening');
  expect(entry?.attachments).toHaveLength(1);
  expect(await find('/journal.md').getData(new TextWriter(), { password })).toContain(
    'Exported evening',
  );
  const stored = await find(`/files/${entry!.attachments[0]!.id}.txt`).getData(
    new Uint8ArrayWriter(),
    { password },
  );
  expect(stored).toEqual(new Uint8Array(await readFile(fixture('notes.txt'))));
  await reader.close();

  await context.close();
});

test('delete account needs the password, then removes the account for good', async ({
  browser,
}) => {
  const email = process.env.E2E_DELETE_EMAIL;
  const password = process.env.E2E_DELETE_PASSWORD;
  if (!email || !password) throw new Error('E2E: global setup did not run.');

  const context = await browser.newContext();
  const page = await signIn(context, { email, password });
  // A stored file, so the deletion has storage to clear first.
  await page.getByRole('link', { name: 'New entry' }).click();
  await page.getByLabel('Title').fill('Soon gone');
  await page.getByRole('button', { name: 'Add to this entry' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('dialog', { name: 'Add to this entry' })
    .getByRole('button', { name: 'Add a file' })
    .click();
  await (await chooser).setFiles(fixture('notes.txt'));
  await page.getByRole('link', { name: 'Close' }).click();
  await openTab(page, 'Settings');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByText('Up to date')).toBeVisible();
  await expect(page.getByText(/waiting to sync/)).toHaveCount(0);

  await page.getByRole('link', { name: 'Delete account' }).click();
  await page.getByLabel('Password').fill(`${password}-wrong`);
  await page.getByRole('button', { name: 'Delete my account forever' }).click();
  // Next's route announcer is an alert too, so match the message itself.
  await expect(page.getByText('That password is not correct.')).toBeVisible();

  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Delete my account forever' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  // The account is gone: signing in again is refused.
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'New entry' })).toHaveCount(0);

  await context.close();
});
