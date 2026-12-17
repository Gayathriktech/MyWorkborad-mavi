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
