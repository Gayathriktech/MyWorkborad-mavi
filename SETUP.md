# My Workboard — setup

My Workboard by MaVi: assign tasks, schedule meetings and keep notes, for schools, colleges and organizations.

## Roles
| | Admin | Team Lead | User |
|---|---|---|---|
| Tasks | all | projects they lead or belong to | assigned to them + their projects |
| Meetings | all | their projects' + invited | invited or organized |
| Team list | full details | names only | names only |
| Invite people, change roles, branding | yes | no | no |
| Create projects, choose who sees them | yes | their own projects | no |

Rules are enforced in the database (Row Level Security), not just hidden on screen.

## One-time Supabase setup
1. **SQL Editor** → run, in order:
   - `supabase/migrations/001_schema_and_access_rules.sql`
   - `supabase/migrations/002_first_admin.sql` (edit the 3 `CHANGE` lines first)
   - `supabase/migrations/003_meetings_guests_and_live_updates.sql`
2. **Edge Functions** → Deploy a new function → name it `invite-user` → paste `supabase/functions/invite-user/index.ts` → Deploy.
3. **Authentication → Sign In / Providers** → turn **off** "Allow new users to sign up".
4. **Authentication → URL Configuration**
   - Site URL: `https://my-workborad.vercel.app`
   - Redirect URLs: add `https://my-workborad.vercel.app/**` and `https://*-mm-26f8.vercel.app/**` (preview links)
5. **Authentication → Users → Add user → Send invitation** to the admin email from step 1.

## Vercel
Project → Settings → Environment Variables (Production and Preview):
- `VITE_SUPABASE_URL` = Project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` = publishable key (`sb_publishable_…`)

Never add the secret / service_role key to Vercel or the code.

## Local development
```
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
```

## Tests for the access rules
```
cd /tmp && npm i @electric-sql/pglite
node supabase/test-access-rules.mjs supabase/migrations/001_schema_and_access_rules.sql
```
