import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';

import { AuthLayout } from '@/components/auth-layout';
import { TextButton } from '@/components/form';
import { ResendEmail } from '@/components/resend-email';
import { emailSchema } from '@/services/auth-forms';

export default function CheckEmailScreen() {
  const { t } = useTranslation();
  const { email = '', kind } = useLocalSearchParams<{ email?: string; kind?: string }>();

  const address = emailSchema.safeParse({ email });

  return (
    <AuthLayout title={t('auth.checkEmail.title')}>
      <Text className="font-body mb-6 text-base text-text">
        {kind === 'reset'
          ? t('auth.checkEmail.reset', { email })
          : t('auth.checkEmail.signUp', { email })}
      </Text>
      {address.success && (kind === 'reset' || kind === 'signUp') ? (
        <ResendEmail key={kind + email} kind={kind} email={address.data.email} />
      ) : null}
      <TextButton label={t('auth.backToSignIn')} onPress={() => router.replace('/sign-in')} />
    </AuthLayout>
  );
}
