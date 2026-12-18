import { expect, it, vi } from 'vitest';

import { submitSignIn } from './sign-in-submit';

it('accepts a manual retry after a rate-limited submit settles', async () => {
  const pending = { current: false };
  let finish!: () => void;
  const submit = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const first = submitSignIn(pending, submit);
  await submitSignIn(pending, submit);
  expect(submit).toHaveBeenCalledTimes(1);
  finish();
  await first;
  expect(submit).toHaveBeenCalledTimes(1);
  submit.mockRejectedValueOnce({ status: 429 });
  await expect(submitSignIn(pending, submit)).rejects.toMatchObject({ status: 429 });
  expect(submit).toHaveBeenCalledTimes(2);
  submit.mockResolvedValueOnce(undefined);
  await submitSignIn(pending, submit);
  expect(submit).toHaveBeenCalledTimes(3);
});
