'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  authErrorKey,
  emailSchema,
  startEmailCooldown,
  type AuthErrorKey,
  type EmailValues,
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

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EmailValues>({ resolver: zodResolver(emailSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: authRedirectUrl('reset'),
    });
    if (error) {
      setFormError(authErrorKey(error));
      return;
    }
    startEmailCooldown('reset', email);
    router.replace(`/check-email?${new URLSearchParams({ email, kind: 'reset' })}`);
  });

  return (
    <AuthLayout title={t('auth.forgot.title')}>
      <p className="font-body mb-4 text-base text-muted">{t('auth.forgot.body')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)}>
        <FormError message={formError ? t(formError) : null} />
        <TextField
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          error={errors.email?.message ? t(errors.email.message as ValidationKey) : undefined}
          {...register('email')}
        />
        <PrimaryButton label={t('auth.forgot.submit')} loading={isSubmitting} />
      </form>
      <TextButton label={t('auth.backToSignIn')} onClick={() => router.replace('/sign-in')} />
    </AuthLayout>
  );
}
