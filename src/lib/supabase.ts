import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && key);

// The publishable key is safe in the browser: Row Level Security in the
// database decides what each signed-in person may read or change.
export const supabase = createClient(url || 'http://localhost', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

// When someone opens an invite or password-reset link, Supabase puts
// `type=invite` / `type=recovery` in the URL. Read it before the client clears it,
// so the app can ask them to choose a password.
export const arrivedToSetPassword = (() => {
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const type = hash.get('type') || query.get('type');
    return type === 'invite' || type === 'recovery';
  } catch {
    return false;
  }
})();

// If a sign-in link was expired or already used, Supabase sends the person back
// with an error in the URL. Keep it so the sign-in page can explain what happened.
export const linkError = (() => {
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const code = hash.get('error_code');
    if (!code) return null;
    window.history.replaceState(null, '', window.location.pathname);
    return code === 'otp_expired'
      ? 'That email link has expired or was already used. Click "Forgot password?" to get a new one, and open only the newest email.'
      : hash.get('error_description')?.replace(/\+/g, ' ') || 'That link did not work. Please request a new one.';
  } catch {
    return null;
  }
})();
