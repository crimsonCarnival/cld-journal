import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';

import { AuthLayout } from '@/components/auth-layout';
import { TextButton } from '@/components/form';

export default function CheckEmailScreen() {
  const { t } = useTranslation();
  const { email = '', kind } = useLocalSearchParams<{ email?: string; kind?: string }>();

  return (
    <AuthLayout title={t('auth.checkEmail.title')}>
      <Text className="mb-6 text-base text-text">
        {kind === 'reset'
          ? t('auth.checkEmail.reset', { email })
          : t('auth.checkEmail.signUp', { email })}
      </Text>
      <TextButton label={t('auth.backToSignIn')} onPress={() => router.replace('/sign-in')} />
    </AuthLayout>
  );
}
