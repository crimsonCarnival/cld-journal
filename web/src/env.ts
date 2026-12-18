// Public configuration only: the Supabase URL and the publishable key, the
// same values mobile ships. Never add the service-role key or any secret
// here or to a NEXT_PUBLIC_* variable. Each name is written out literally so
// Next can inline it into the browser bundle.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function publicEnv(): { supabaseUrl: string; supabasePublishableKey: string } {
  if (!url || !publishableKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  }
  return { supabaseUrl: url, supabasePublishableKey: publishableKey };
}
