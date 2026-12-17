'use client';

import { emailSchema } from '@journal/data';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { AuthLayout } from '@/components/auth-layout';
import { TextButton } from '@/components/form';
import { ResendEmail } from '@/components/resend-email';

export default function CheckEmailPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useSearchParams();
  const email = params.get('email') ?? '';
  const kind = params.get('kind');
  const address = emailSchema.safeParse({ email });

  return (
    <AuthLayout title={t('auth.checkEmail.title')}>
      <p className="font-body mb-6 text-base text-text">
        {kind === 'reset'
          ? t('auth.checkEmail.reset', { email })
          : t('auth.checkEmail.signUp', { email })}
      </p>
      {address.success && (kind === 'reset' || kind === 'signUp') ? (
        <ResendEmail key={kind + email} kind={kind} email={address.data.email} />
      ) : null}
      <TextButton label={t('auth.backToSignIn')} onClick={() => router.replace('/sign-in')} />
    </AuthLayout>
  );
}
