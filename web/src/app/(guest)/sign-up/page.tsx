'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  authErrorKey,
  signUpSchema,
  startEmailCooldown,
  type AuthErrorKey,
  type SignInValues,
  type ValidationKey,
} from '@journal/data';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { authRedirectUrl } from '@/auth/email-links';
import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextButton, TextField } from '@/components/form';
import { getSupabase } from '@/supabase/browser-client';

export default function SignUpPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    const { error } = await getSupabase().auth.signUp({
      email,
      password,
      options: { emailRedirectTo: authRedirectUrl('signUp') },
    });
    if (error) {
      setFormError(authErrorKey(error));
      return;
    }
    // With email confirmation on, Supabase answers the same way whether or not
    // the address already has an account, so nobody can probe for accounts.
    startEmailCooldown('signUp', email);
    router.replace(`/check-email?${new URLSearchParams({ email, kind: 'signUp' })}`);
  });

  const fieldError = (key?: string) => (key ? t(key as ValidationKey) : undefined);

  return (
    <AuthLayout title={t('auth.signUp.title')}>
      <form noValidate onSubmit={(event) => void onSubmit(event)}>
        <FormError message={formError ? t(formError) : null} />
        <TextField
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          error={fieldError(errors.email?.message)}
          {...register('email')}
        />
        <TextField
          label={t('auth.password')}
          type="password"
          autoComplete="new-password"
          hint={t('auth.passwordHint')}
          error={fieldError(errors.password?.message)}
          {...register('password')}
        />
        <PrimaryButton label={t('auth.signUp.submit')} loading={isSubmitting} />
      </form>
      <TextButton label={t('auth.signUp.toSignIn')} onClick={() => router.replace('/sign-in')} />
    </AuthLayout>
  );
}
