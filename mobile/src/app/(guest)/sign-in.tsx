import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextButton, TextField } from '@/components/form';
import { ResendEmail } from '@/components/resend-email';
import { authErrorKey, type AuthErrorKey } from '@/services/auth';
import { signInSchema, type SignInValues, type ValidationKey } from '@/services/auth-forms';
import { supabase } from '@/services/supabase';

export default function SignInScreen() {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const submitInProgress = useRef(false);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    setUnconfirmed(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    // On success the session guard in app/_layout.tsx switches to the app.
    if (error) {
      const message = authErrorKey(error);
      setFormError(message);
      if (message === 'auth.errors.emailNotConfirmed') setUnconfirmed(email);
    }
  });

  const onSubmit = async () => {
    if (submitInProgress.current) return;

    submitInProgress.current = true;
    try {
      await submit();
    } finally {
      submitInProgress.current = false;
    }
  };

  const fieldError = (key?: string) => (key ? t(key as ValidationKey) : undefined);

  return (
    <AuthLayout title={t('auth.signIn.title')}>
      <FormError message={formError ? t(formError) : null} />
      {unconfirmed ? <ResendEmail key={unconfirmed} email={unconfirmed} kind="signUp" /> : null}
      <Controller
        control={control}
        name="email"
        render={({ field }) => (
          <TextField
            label={t('auth.email')}
            editable={!isSubmitting}
            value={field.value}
            onChangeText={(value) => {
              field.onChange(value);
              if (unconfirmed) {
                setUnconfirmed(null);
                setFormError(null);
              }
            }}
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
            editable={!isSubmitting}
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
