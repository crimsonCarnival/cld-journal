import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextButton, TextField } from '@/components/form';
import { authErrorKey, type AuthErrorKey } from '@/services/auth';
import { signInSchema, type SignInValues, type ValidationKey } from '@/services/auth-forms';
import { supabase } from '@/services/supabase';

export default function SignInScreen() {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    // On success the session guard in app/_layout.tsx switches to the app.
    if (error) setFormError(authErrorKey(error));
  });

  const fieldError = (key?: string) => (key ? t(key as ValidationKey) : undefined);

  return (
    <AuthLayout title={t('auth.signIn.title')}>
      <FormError message={formError ? t(formError) : null} />
      <Controller
        control={control}
        name="email"
        render={({ field }) => (
          <TextField
            label={t('auth.email')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldError(errors.email?.message)}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
        )}
      />
      <Controller
        control={control}
        name="password"
        render={({ field }) => (
          <TextField
            label={t('auth.password')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldError(errors.password?.message)}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            onSubmitEditing={() => void onSubmit()}
          />
        )}
      />
      <PrimaryButton
        label={t('auth.signIn.submit')}
        loading={isSubmitting}
        onPress={() => void onSubmit()}
      />
      <TextButton label={t('auth.signIn.forgot')} onPress={() => router.push('/forgot-password')} />
      <TextButton label={t('auth.signIn.toSignUp')} onPress={() => router.replace('/sign-up')} />
    </AuthLayout>
  );
}
