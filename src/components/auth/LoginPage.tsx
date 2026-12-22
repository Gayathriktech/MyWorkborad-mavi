import React, { useState } from 'react';
import { supabase, isSupabaseConfigured, linkError } from '../../lib/supabase';
import { Lock, Mail, ArrowRight, KeyRound, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';

const Shell: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
  <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center px-4 relative overflow-hidden">
    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[420px] blur-[140px] opacity-25 pointer-events-none rounded-full bg-indigo-600" />
    <div className="relative z-10 w-full max-w-sm">
      <div className="flex items-center gap-3 mb-8 justify-center">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-cyan-400 flex items-center justify-center font-black text-white text-lg shadow-lg shadow-indigo-500/20">
          M
        </div>
        <div>
          <div className="font-bold text-lg tracking-tight text-white">My Workboard</div>
          <div className="text-[11px] text-slate-400">by MaVi Solution</div>
        </div>
      </div>
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-xl">
        <h1 className="text-lg font-semibold text-white">{title}</h1>
        <p className="text-xs text-slate-400 mt-1 mb-5">{subtitle}</p>
        {children}
      </div>
      <p className="text-center text-[11px] text-slate-500 mt-6">
        Tasks, meetings and notes for schools, colleges and companies.
      </p>
    </div>
  </div>
);

const inputCls =
  'w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';

// Password box with an eye button to show or hide what was typed.
const PasswordField: React.FC<{
  value: string; onChange: (v: string) => void; placeholder: string;
  autoComplete: string; icon: 'lock' | 'key';
}> = ({ value, onChange, placeholder, autoComplete, icon }) => {
  const [show, setShow] = useState(false);
  const Icon = icon === 'lock' ? Lock : KeyRound;
  return (
    <div className="relative">
      <Icon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
      <input
        type={show ? 'text' : 'password'}
        required
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${inputCls} pr-10`}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        onClick={() => setShow(v => !v)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-white"
        aria-label={show ? 'Hide password' : 'Show password'}
        title={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
};

const Notice: React.FC<{ kind: 'error' | 'ok'; text: string }> = ({ kind, text }) => (
  <div className={`flex items-start gap-2 text-xs rounded-xl px-3 py-2 ${kind === 'error' ? 'bg-red-950/40 text-red-300 border border-red-900/60' : 'bg-emerald-950/40 text-emerald-300 border border-emerald-900/60'}`}>
    {kind === 'error' ? <AlertCircle size={14} className="shrink-0 mt-0.5" /> : <CheckCircle2 size={14} className="shrink-0 mt-0.5" />}
    <span>{text}</span>
  </div>
);

export const LoginPage: React.FC = () => {
  const [mode, setMode] = useState<'signin' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(linkError);
  const [info, setInfo] = useState<string | null>(null);

  if (!isSupabaseConfigured) {
    return (
      <Shell title="Setup needed" subtitle="The app is not connected to its database yet.">
        <Notice kind="error" text="Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the environment variables, then redeploy." />
      </Shell>
    );
  }

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
  };

  const sendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    setBusy(false);
    if (error) setError(error.message);
    else setInfo('If that email has an account, a reset link is on its way.');
  };

  if (mode === 'forgot') {
    return (
      <Shell title="Reset your password" subtitle="We'll email you a link to choose a new password.">
        <form onSubmit={sendReset} className="space-y-3">
          <div className="relative">
            <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@school.edu" className={inputCls} autoComplete="email" />
          </div>
          {error && <Notice kind="error" text={error} />}
          {info && <Notice kind="ok" text={info} />}
          <button disabled={busy} className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors">
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
          <button type="button" onClick={() => { setMode('signin'); setError(null); setInfo(null); }} className="w-full text-xs text-slate-400 hover:text-white">
            Back to sign in
          </button>
        </form>
      </Shell>
    );
  }

  return (
    <Shell title="Sign in" subtitle="Use the email your admin invited.">
      <form onSubmit={signIn} className="space-y-3">
        <div className="relative">
          <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@school.edu" className={inputCls} autoComplete="email" />
        </div>
        <PasswordField value={password} onChange={setPassword} placeholder="Password" autoComplete="current-password" icon="lock" />
        {error && <Notice kind="error" text={error} />}
        <button disabled={busy} className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors">
          {busy ? 'Signing in…' : <>Sign in <ArrowRight size={15} /></>}
        </button>
        <button type="button" onClick={() => { setMode('forgot'); setError(null); }} className="w-full text-xs text-slate-400 hover:text-white">
          Forgot password?
        </button>
      </form>
      <p className="text-[11px] text-slate-500 mt-5 border-t border-slate-800 pt-4">
        No account? Accounts are created by your organization's admin. Ask them to invite you.
      </p>
    </Shell>
  );
};

export const SetPasswordPage: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true); setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(error.message);
    else {
      window.history.replaceState(null, '', window.location.pathname);
      onDone();
    }
  };

  return (
    <Shell title="Choose your password" subtitle="You'll use this with your email to sign in from now on.">
      <form onSubmit={submit} className="space-y-3">
        <PasswordField value={password} onChange={setPassword} placeholder="New password (8+ characters)" autoComplete="new-password" icon="key" />
        <PasswordField value={confirm} onChange={setConfirm} placeholder="Repeat password" autoComplete="new-password" icon="key" />
        {error && <Notice kind="error" text={error} />}
        <button disabled={busy} className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors">
          {busy ? 'Saving…' : 'Save password and continue'}
        </button>
      </form>
    </Shell>
  );
};

export const StatusScreen: React.FC<{ title: string; text: string; onSignOut?: () => void }> = ({ title, text, onSignOut }) => (
  <Shell title={title} subtitle={text}>
    {onSignOut && (
      <button onClick={onSignOut} className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white transition-colors">
        Sign out
      </button>
    )}
  </Shell>
);
