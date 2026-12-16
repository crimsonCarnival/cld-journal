import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextButton, TextField } from '@/components/form';
import { authErrorKey, authRedirectUrl, type AuthErrorKey } from '@/services/auth';
import { signUpSchema, type SignInValues, type ValidationKey } from '@/services/auth-forms';
import { startEmailCooldown } from '@/services/resend-email';
import { supabase } from '@/services/supabase';

export default function SignUpScreen() {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: authRedirectUrl() },
    });
    if (error) {
      setFormError(authErrorKey(error));
      return;
    }
    // With email confirmation on, Supabase answers the same way whether or not
    // the address already has an account, so nobody can probe for accounts.
    startEmailCooldown('signUp', email);
    router.replace({ pathname: '/check-email', params: { email, kind: 'signUp' } });
  });

  const fieldError = (key?: string) => (key ? t(key as ValidationKey) : undefined);

  return (
    <AuthLayout title={t('auth.signUp.title')}>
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
            hint={t('auth.passwordHint')}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={() => void onSubmit()}
          />
        )}
      />
      <PrimaryButton
        label={t('auth.signUp.submit')}
        loading={isSubmitting}
        onPress={() => void onSubmit()}
      />
      <TextButton label={t('auth.signUp.toSignIn')} onPress={() => router.replace('/sign-in')} />
    </AuthLayout>
  );
}
