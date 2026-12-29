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

## Database updates
Run each file in `supabase/migrations` once, in number order, in Supabase → SQL Editor.
`011_task_team.sql` adds a Team / Department to each task.
`010_timesheet.sql` adds the Timesheet (check in / out, leave, approvals).
`009_team_members_see_team_projects.sql` lets team members open their team's projects.
`008_teams_and_workload.sql` adds teams, the stricter User view (own tasks only), user comments,
and the workload / backlog settings. Run it **before** merging the app change that uses it.

## Local development
```
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
```

## Tests for the access rules
```
cd /tmp && npm i @electric-sql/pglite
cd supabase/migrations
node ../test-access-rules.mjs 001_*.sql 003_*.sql 004_*.sql 005_*.sql 006_*.sql 007_*.sql 008_*.sql 009_*.sql 010_*.sql 011_*.sql
```
