'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  authErrorKey,
  signInSchema,
  submitSignIn,
  type AuthErrorKey,
  type SignInValues,
  type ValidationKey,
} from '@journal/data';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextButton, TextField } from '@/components/form';
import { ResendEmail } from '@/components/resend-email';
import { getSupabase } from '@/supabase/browser-client';

export default function SignInPage() {
  const { t } = useTranslation();
  const router = useRouter();
  // Set by /auth/callback when an email link could not be used.
  const callbackFailed = useSearchParams().get('error') === 'callback';
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const submitInProgress = useRef(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    setUnconfirmed(null);
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    if (error) {
      const message = authErrorKey(error);
      setFormError(message);
      if (message === 'auth.errors.emailNotConfirmed') setUnconfirmed(email);
      return;
    }
    router.replace('/');
  });

  const fieldError = (key?: string) => (key ? t(key as ValidationKey) : undefined);
  const email = register('email', {
    onChange: () => {
      if (unconfirmed) {
        setUnconfirmed(null);
        setFormError(null);
      }
    },
  });

  return (
    <AuthLayout title={t('auth.signIn.title')}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submitSignIn(submitInProgress, () => submit());
        }}
      >
        <FormError
          message={formError ? t(formError) : callbackFailed ? t('auth.callback.failed') : null}
        />
        {unconfirmed ? <ResendEmail key={unconfirmed} email={unconfirmed} kind="signUp" /> : null}
        <TextField
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          disabled={isSubmitting}
          error={fieldError(errors.email?.message)}
          {...email}
        />
        <TextField
          label={t('auth.password')}
          type="password"
          autoComplete="current-password"
          disabled={isSubmitting}
          error={fieldError(errors.password?.message)}
          {...register('password')}
        />
        <PrimaryButton label={t('auth.signIn.submit')} loading={isSubmitting} />
      </form>
      <TextButton label={t('auth.signIn.forgot')} onClick={() => router.push('/forgot-password')} />
      <TextButton label={t('auth.signIn.toSignUp')} onClick={() => router.replace('/sign-up')} />
    </AuthLayout>
  );
}
