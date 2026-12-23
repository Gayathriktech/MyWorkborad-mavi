import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, User as UserIcon, KeyRound, Eye, EyeOff } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { supabase } from '../../lib/supabase';
import { roleLabel } from '../layout/Header';

const field = 'w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500';

// "My profile": see your account, edit your own details, change your password.
export const ProfileModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { currentUser, activeTenant, updateMyProfile, showToast } = useWorkspace();
  const [name, setName] = useState(currentUser?.name || '');
  const [title, setTitle] = useState(currentUser?.title || '');
  const [department, setDepartment] = useState(currentUser?.department || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [busy, setBusy] = useState(false);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [passBusy, setPassBusy] = useState(false);
  const [passMsg, setPassMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Close with the Esc key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!currentUser) return null;

  const saveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const ok = await updateMyProfile({ name: name.trim(), title: title.trim(), department: department.trim(), phone: phone.trim() });
    setBusy(false);
    if (ok) showToast('Profile saved');
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 8) { setPassMsg({ ok: false, text: 'Use at least 8 characters.' }); return; }
    if (newPass !== confirmPass) { setPassMsg({ ok: false, text: 'The two passwords do not match.' }); return; }
    setPassBusy(true);
    const { error } = await supabase.auth.updateUser({ password: newPass });
    setPassBusy(false);
    if (error) setPassMsg({ ok: false, text: error.message });
    else { setPassMsg({ ok: true, text: 'Password changed.' }); setNewPass(''); setConfirmPass(''); }
  };

  // Rendered into <body> so the header can't clip it; opens a little below the top
  // bar, scrolls inside, and keeps the title bar with the Close button always visible.
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-start justify-center bg-black/60 backdrop-blur-sm px-4 pt-20 pb-6 overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[calc(100vh-7rem)] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white flex items-center gap-2"><UserIcon size={16} className="text-indigo-400" /> My profile</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-300 bg-slate-800 hover:text-white hover:bg-slate-700 border border-slate-700" aria-label="Close" title="Close"><X size={16} /></button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          <div className="flex items-center gap-3">
            <img src={currentUser.avatar} alt={currentUser.name} className="w-14 h-14 rounded-xl object-cover border border-slate-700" />
            <div className="min-w-0">
              <div className="text-base font-bold text-white truncate">{currentUser.name}</div>
              <div className="text-xs text-slate-400 truncate">{currentUser.email}</div>
              <div className="text-[11px] text-indigo-300 mt-0.5">{roleLabel(currentUser.role)} · {activeTenant.name}</div>
            </div>
          </div>

          <form onSubmit={saveDetails} className="space-y-3">
            <div className="text-xs font-semibold text-slate-300">Your details</div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2"><label className="block text-[11px] text-slate-400 mb-1">Full name</label><input required value={name} onChange={e => setName(e.target.value)} className={field} /></div>
              <div><label className="block text-[11px] text-slate-400 mb-1">Title</label><input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Manager" className={field} /></div>
              <div><label className="block text-[11px] text-slate-400 mb-1">Department</label><input value={department} onChange={e => setDepartment(e.target.value)} placeholder="e.g. Sales" className={field} /></div>
              <div className="col-span-2"><label className="block text-[11px] text-slate-400 mb-1">Phone</label><input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Optional" className={field} /></div>
            </div>
            <p className="text-[11px] text-slate-500">Your email and role can only be changed by an admin.</p>
            <div className="flex justify-end">
              <button disabled={busy} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60">{busy ? 'Saving…' : 'Save details'}</button>
            </div>
          </form>

          <form onSubmit={changePassword} className="space-y-3 pt-5 border-t border-slate-800">
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5"><KeyRound size={13} /> Change password</div>
            <div className="relative">
              <input type={showPass ? 'text' : 'password'} value={newPass} onChange={e => setNewPass(e.target.value)} placeholder="New password (8+ characters)" className={`${field} pr-10`} autoComplete="new-password" />
              <button type="button" onClick={() => setShowPass(v => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white" aria-label={showPass ? 'Hide password' : 'Show password'}>
                {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            <input type={showPass ? 'text' : 'password'} value={confirmPass} onChange={e => setConfirmPass(e.target.value)} placeholder="Repeat new password" className={field} autoComplete="new-password" />
            {passMsg && <div className={`text-[11px] ${passMsg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{passMsg.text}</div>}
            <div className="flex justify-end">
              <button disabled={passBusy || !newPass} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-700 hover:bg-slate-600 disabled:opacity-50">{passBusy ? 'Saving…' : 'Change password'}</button>
            </div>
          </form>
        </div>

        <div className="shrink-0 flex justify-end px-5 py-3 border-t border-slate-800">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700">Close</button>
        </div>
      </div>
    </div>,
    document.body
  );
};
