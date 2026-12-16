import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';

import { AuthLayout } from '@/components/auth-layout';
import { TextButton } from '@/components/form';
import { supabase } from '@/services/supabase';
import { useTheme } from '@/theme/theme-provider';

// Target of every email link (sign-up confirmation, password reset). The link
// carries a one-time PKCE `code`; exchanging it needs the code verifier this
// device stored when the email was requested, so links only work on the same
// device. Opened elsewhere, the exchange fails and we explain that.
export default function AuthCallbackScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const [exchangeFailed, setExchangeFailed] = useState(false);
  // A code is single-use: a second exchange (React dev double effects) would
  // fail and flash the error screen.
  const started = useRef(false);

  useEffect(() => {
    if (!code || started.current) return;
    started.current = true;

    // supabase-js emits PASSWORD_RECOVERY (instead of SIGNED_IN) during the
    // exchange when the code came from a reset email.
    let recovery = false;
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') recovery = true;
    });

    void supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      listener.subscription.unsubscribe();
      if (error) setExchangeFailed(true);
      else router.replace(recovery ? '/reset-password' : '/');
    });
  }, [code]);

  if (!code || exchangeFailed) {
    return (
      <AuthLayout title={t('common.appName')}>
        <Text className="font-body mb-6 text-base text-text">{t('auth.callback.failed')}</Text>
        <TextButton label={t('auth.backToSignIn')} onPress={() => router.replace('/sign-in')} />
      </AuthLayout>
    );
  }

  return (
    <View className="flex-1 items-center justify-center bg-background">
      <ActivityIndicator color={colors.accent} />
      <Text className="font-body mt-4 text-base text-muted">{t('auth.callback.working')}</Text>
    </View>
  );
}
