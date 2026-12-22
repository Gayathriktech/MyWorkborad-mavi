// Supabase Edge Function: invite-user
// Called by an Admin from the Team page. Checks the caller is an Admin,
// records the invitation (role + organization), then emails the invite link.
// The secret key stays on Supabase's servers; it is never sent to the browser.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Who is calling?
  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: caller, error: callerErr } = await admin.auth.getUser(token);
  if (callerErr || !caller?.user) return json({ error: 'Please sign in again' }, 401);

  const { data: me, error: meErr } = await admin.from('profiles').select('tenant_id, role').eq('id', caller.user.id).maybeSingle();
  if (meErr) return json({ error: `Could not check your role: ${meErr.message}` }, 500);
  if (!me || me.role !== 'admin') return json({ error: 'Only an admin can invite people' }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'Invalid request' }, 400); }
  const email = String(body.email || '').trim().toLowerCase();
  const name = String(body.name || '').trim();
  const role = ['admin', 'lead', 'user'].includes(body.role) ? body.role : 'user';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Enter a valid email' }, 400);
  if (!name) return json({ error: 'Enter a name' }, 400);

  const { data: existing } = await admin.from('profiles').select('id').ilike('email', email).maybeSingle();
  if (existing) return json({ error: 'This person already has an account' }, 409);

  const { error: invErr } = await admin.from('invitations').upsert({
    email, name, role, tenant_id: me.tenant_id,
    department: String(body.department || ''), title: String(body.title || ''),
    invited_by: caller.user.id,
  });
  if (invErr) return json({ error: invErr.message }, 400);

  // Option 1: admin sets a temporary password; no email is sent.
  const password = typeof body.password === 'string' ? body.password : '';
  if (password) {
    if (password.length < 8) {
      await admin.from('invitations').delete().eq('email', email);
      return json({ error: 'Password must be at least 8 characters' }, 400);
    }
    const { error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (!createErr) return json({ ok: true, created: true }); // profile is made by the new-user trigger
    if (!/already (been )?registered|already exists/i.test(createErr.message)) {
      await admin.from('invitations').delete().eq('email', email);
      return json({ error: createErr.message }, 400);
    }
    // Login exists already: fall through to the linking code below.
  }

  // Option 2: email invite (Supabase's free email allows only a few per hour).
  let mailErr: { message: string } | null = null;
  if (password) {
    mailErr = { message: 'already registered' };
  } else {
    const { error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: typeof body.redirectTo === 'string' ? body.redirectTo : undefined,
    });
    mailErr = error;
  }
  if (mailErr) {
    // The person may already have a login (e.g. created in the Supabase dashboard)
    // but no profile yet. In that case, link them to this organization directly.
    if (/already (been )?registered|already exists/i.test(mailErr.message)) {
      let found: { id: string } | undefined;
      for (let page = 1; page <= 20 && !found; page++) {
        const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        found = data?.users.find(u => (u.email || '').toLowerCase() === email);
        if (!data || data.users.length < 1000) break;
      }
      if (found) {
        const { error: pErr } = await admin.from('profiles').insert({
          id: found.id, tenant_id: me.tenant_id, name, email, role,
          department: String(body.department || ''), title: String(body.title || ''),
        });
        await admin.from('invitations').delete().eq('email', email);
        if (pErr) return json({ error: pErr.message }, 400);
        return json({ ok: true, linkedExisting: true });
      }
    }
    await admin.from('invitations').delete().eq('email', email);
    return json({ error: mailErr.message }, 400);
  }
  return json({ ok: true });
});
