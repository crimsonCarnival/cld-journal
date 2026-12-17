import { z } from 'zod';

// Error messages are i18n keys, translated where they are shown.
export type ValidationKey =
  'auth.validation.email' | 'auth.validation.passwordLength' | 'auth.validation.required';

const msg = (key: ValidationKey) => ({ error: key });

const email = z
  .string()
  .trim()
  .pipe(z.email(msg('auth.validation.email')));
// Matches auth.minimum_password_length in supabase/config.jsonc.
const newPassword = z.string().min(8, msg('auth.validation.passwordLength'));

// Sign-in only checks presence: the server decides whether it is correct.
export const signInSchema = z.object({
  email,
  password: z.string().min(1, msg('auth.validation.required')),
});
export const signUpSchema = z.object({ email, password: newPassword });
export const emailSchema = z.object({ email });
export const newPasswordSchema = z.object({ password: newPassword });

export type SignInValues = z.infer<typeof signInSchema>;
export type EmailValues = z.infer<typeof emailSchema>;
export type NewPasswordValues = z.infer<typeof newPasswordSchema>;
