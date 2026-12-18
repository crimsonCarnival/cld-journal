import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

import { AuthProvider } from '@/auth/auth-provider';
import { ServiceWorker } from '@/components/service-worker';
import { I18nProvider } from '@/i18n/i18n-provider';
import { requestLanguage } from '@/i18n/request-language';
import { ThemeProvider } from '@/theme/theme-provider';
import { tokensCss } from '@/theme/tokens-css';

import './globals.css';

export const metadata: Metadata = {
  title: 'Journal',
  // A private journal: keep it out of search engines.
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const requestHeaders = await headers();
  const nonce = requestHeaders.get('x-nonce') ?? undefined;
  const language = requestLanguage(requestHeaders.get('accept-language'));
  return (
    <html lang={language} suppressHydrationWarning>
      <head>
        <style nonce={nonce} dangerouslySetInnerHTML={{ __html: tokensCss() }} />
      </head>
      <body className="font-body bg-background text-text antialiased">
        <I18nProvider language={language}>
          <ThemeProvider>
            <AuthProvider>{children}</AuthProvider>
            <ServiceWorker />
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
