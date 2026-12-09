import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextField } from '@/components/form';
import { authErrorKey, type AuthErrorKey } from '@/services/auth';
import {
  newPasswordSchema,
  type NewPasswordValues,
  type ValidationKey,
} from '@/services/auth-forms';
import { supabase } from '@/services/supabase';

// Reached from a password-reset link (auth/callback) with a fresh recovery
// session, so the user is already signed in here.
export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '' },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setFormError(authErrorKey(error));
      return;
    }
    router.replace('/');
  });

  return (
    <AuthLayout title={t('auth.reset.title')}>
      <FormError message={formError ? t(formError) : null} />
      <Controller
        control={control}
        name="password"
        render={({ field }) => (
          <TextField
            label={t('auth.newPassword')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={
              errors.password?.message ? t(errors.password.message as ValidationKey) : undefined
            }
            hint={t('auth.passwordHint')}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={() => void onSubmit()}
          />
        )}
      />
      <PrimaryButton
        label={t('auth.reset.submit')}
        loading={isSubmitting}
        onPress={() => void onSubmit()}
      />
    </AuthLayout>
  );
}
