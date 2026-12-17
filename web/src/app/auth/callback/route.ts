import { NextResponse, type NextRequest } from 'next/server';

import { callbackTarget } from '@/auth/callback-target';
import { createServerSupabase } from '@/supabase/server-client';

/**
 * Target of every email link (sign-up confirmation, password reset). The
 * one-time PKCE `code` is exchanged with the verifier cookie this browser
 * stored when the email was requested, so a link opened in another browser
 * fails, and the sign-in screen explains why.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  if (code) {
    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(callbackTarget(searchParams.get('next')), origin));
    }
  }
  return NextResponse.redirect(new URL('/sign-in?error=callback', origin));
}
