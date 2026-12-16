import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';

import { AuthLayout } from '@/components/auth-layout';
import { FormError, PrimaryButton, TextButton, TextField } from '@/components/form';
import { authErrorKey, authRedirectUrl, type AuthErrorKey } from '@/services/auth';
import { emailSchema, type EmailValues, type ValidationKey } from '@/services/auth-forms';
import { startEmailCooldown } from '@/services/resend-email';
import { supabase } from '@/services/supabase';

export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<AuthErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EmailValues>({ resolver: zodResolver(emailSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: authRedirectUrl(),
    });
    if (error) {
      setFormError(authErrorKey(error));
      return;
    }
    startEmailCooldown('reset', email);
    router.replace({ pathname: '/check-email', params: { email, kind: 'reset' } });
  });

  return (
    <AuthLayout title={t('auth.forgot.title')}>
      <Text className="font-body mb-4 text-base text-muted">{t('auth.forgot.body')}</Text>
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
            error={errors.email?.message ? t(errors.email.message as ValidationKey) : undefined}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            onSubmitEditing={() => void onSubmit()}
          />
        )}
      />
      <PrimaryButton
        label={t('auth.forgot.submit')}
        loading={isSubmitting}
        onPress={() => void onSubmit()}
      />
      <TextButton label={t('auth.backToSignIn')} onPress={() => router.replace('/sign-in')} />
    </AuthLayout>
  );
}
