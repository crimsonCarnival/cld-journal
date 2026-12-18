'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  authErrorKey,
  newPasswordSchema,
  type AuthErrorKey,
  type NewPasswordValues,
  type ValidationKey,
} from '@journal/data';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextField } from '@/components/form';
import { getSupabase } from '@/supabase/browser-client';

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '' },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    const { error } = await getSupabase().auth.updateUser({ password });
    if (error) {
      setFormError(authErrorKey(error));
      return;
    }
    router.replace('/');
  });

  return (
    <AuthLayout title={t('auth.reset.title')}>
      <form noValidate onSubmit={(event) => void onSubmit(event)}>
        <FormError message={formError ? t(formError) : null} />
        <TextField
          label={t('auth.newPassword')}
          type="password"
          autoComplete="new-password"
          hint={t('auth.passwordHint')}
          error={errors.password?.message ? t(errors.password.message as ValidationKey) : undefined}
          {...register('password')}
        />
        <PrimaryButton label={t('auth.reset.submit')} loading={isSubmitting} />
      </form>
    </AuthLayout>
  );
}
