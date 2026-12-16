import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text } from 'react-native';

import { FormError, PrimaryButton, TextField } from '@/components/form';
import { BackHeader, ScreenFrame } from '@/components/screen';
import { deleteAccount, type DeleteOutcome } from '@/services/account-deletion';
import { useAuth } from '@/services/auth';
import { useData } from '@/services/data-provider';

const MESSAGES: Record<Exclude<DeleteOutcome, 'deleted'>, string> = {
  wrongPassword: 'deleteAccount.wrongPassword',
  offline: 'deleteAccount.offline',
  failed: 'deleteAccount.failed',
};

/** Deletes the account after the password is entered again. */
export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const data = useData();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const email = session?.user.email;
  const submit = async () => {
    if (!data || !email || !password || busy) return;
    setBusy(true);
    setError(null);
    const outcome = await deleteAccount(data.db, { id: data.userId, email }, password);
    // On success the session ends and the router shows the sign-in screens.
    if (outcome !== 'deleted') {
      setError(t(MESSAGES[outcome] as 'deleteAccount.failed'));
      setBusy(false);
    }
  };

  return (
    <ScreenFrame>
      <BackHeader title={t('deleteAccount.title')} />
      <ScrollView
        contentContainerClassName="gap-4 px-5 pb-10"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Text className="font-body text-base text-text">{t('deleteAccount.body')}</Text>
        <Text className="font-body text-sm text-muted">{t('deleteAccount.exportFirst')}</Text>
        <FormError message={error} />
        <TextField
          label={t('deleteAccount.password')}
          hint={t('deleteAccount.passwordHint')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={() => void submit()}
        />
        <PrimaryButton
          label={t(busy ? 'deleteAccount.working' : 'deleteAccount.confirm')}
          loading={busy}
          onPress={() => void submit()}
        />
      </ScrollView>
    </ScreenFrame>
  );
}
