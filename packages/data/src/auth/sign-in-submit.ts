export async function submitSignIn(
  pending: { current: boolean },
  submit: () => Promise<void>,
): Promise<void> {
  if (pending.current) return;
  pending.current = true;
  try {
    await submit();
  } finally {
    pending.current = false;
  }
}
