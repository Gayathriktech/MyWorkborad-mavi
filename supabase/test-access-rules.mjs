import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
// Pass one or more migration files, in order.
const sql = process.argv.slice(2).map(f => fs.readFileSync(f, 'utf8')).join('\n;\n');
await db.exec(`
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create role authenticated;
create role service_role;
create role anon;
create publication supabase_realtime;
`);
try { await db.exec(sql); } catch(e){ console.log("SQL ERROR:", e.message); process.exit(1); }
await db.exec(`grant usage on schema public, auth to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public, auth to authenticated;`);
const U = { admin:'00000000-0000-0000-0000-00000000000a', lead:'00000000-0000-0000-0000-00000000000b', user:'00000000-0000-0000-0000-00000000000c', other:'00000000-0000-0000-0000-00000000000d', outsider:'00000000-0000-0000-0000-00000000000e', rando:'00000000-0000-0000-0000-00000000000f' };
await db.exec(`
insert into tenants(id,name,domain) values ('10000000-0000-0000-0000-000000000001','MaVi','mavisolution.com'),('10000000-0000-0000-0000-000000000002','Other Org','other.com');
insert into invitations(email,tenant_id,name,role) values
 ('admin@m.com','10000000-0000-0000-0000-000000000001','Admin','admin'),
 ('lead@m.com','10000000-0000-0000-0000-000000000001','Lead','lead'),
 ('user@m.com','10000000-0000-0000-0000-000000000001','User','user'),
 ('other@m.com','10000000-0000-0000-0000-000000000001','Other','user'),
 ('x@o.com','10000000-0000-0000-0000-000000000002','Outsider','admin');
insert into auth.users values ('${U.admin}','admin@m.com'),('${U.lead}','lead@m.com'),('${U.user}','user@m.com'),('${U.other}','other@m.com'),('${U.outsider}','x@o.com'),('${U.rando}','rando@evil.com');
insert into projects(id,tenant_id,key,name,lead_id) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','A','Alpha','${U.lead}'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','B','Bravo (secret)','${U.admin}');
insert into project_members values ('20000000-0000-0000-0000-000000000001','${U.user}');
insert into tasks(tenant_id,project_id,key,title,assignee_id) values
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','A-1','alpha task for other','${U.other}'),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','B-1','bravo task for user','${U.user}'),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','B-2','bravo secret','${U.admin}');
insert into meetings(id,tenant_id,organizer_id,title,starts_at) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','${U.admin}','Board meeting (user invited)',now()),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','${U.admin}','Salary review (private)',now());
insert into meeting_attendees values ('30000000-0000-0000-0000-000000000001','${U.user}');
`);
let fails=0;
async function as(who, q){ await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${U[who]}',false);`); try { return (await db.query(q)).rows; } catch(e){ return 'ERR: '+e.message; } finally { await db.exec('reset role'); } }
function check(name, got, want){ const ok = JSON.stringify(got)===JSON.stringify(want); if(!ok) fails++; console.log((ok?'PASS':'FAIL')+'  '+name+(ok?'':'  got='+JSON.stringify(got))); }
const keys = r => Array.isArray(r)? r.map(x=>Object.values(x)[0]).sort(): r;
check('profiles created only for invited', keys(await db.query('select email from profiles').then(r=>r.rows)), ['admin@m.com','lead@m.com','other@m.com','user@m.com','x@o.com']);
check('admin sees all tasks', keys(await as('admin','select key from tasks')), ['A-1','B-1','B-2']);
check('lead sees own project tasks only', keys(await as('lead','select key from tasks')), ['A-1']);
check('user sees only tasks assigned to them', keys(await as('user','select key from tasks')), ['B-1']);
check('user sees only linked projects (assignment links them)', keys(await as('user','select name from projects')), ['Alpha','Bravo (secret)']);
check('user sees only invited meeting', keys(await as('user','select title from meetings')), ['Board meeting (user invited)']);
check('admin sees all meetings', keys(await as('admin','select title from meetings')).length, 2);
check('user sees only own profile row', keys(await as('user','select email from profiles')), ['user@m.com']);
check('user team list (names, own org)', keys(await as('user','select name from team_directory')), ['Admin','Lead','Other','User']);
check('team list has no email column', (await as('user','select * from team_directory limit 1'))[0].email, undefined);
check('outsider sees nothing of MaVi', keys(await as('outsider','select key from tasks')), []);
check('uninvited signup sees nothing', keys(await as('rando','select name from team_directory')), []);
check('user cannot make self admin', String(await as('user',`update profiles set role='admin' where id='${U.user}'`)).startsWith('ERR'), true);
await as('user',`update tasks set assignee_id='${U.user}' where key='A-1'`);
check('user cannot reassign task', keys(await as('admin',`select assignee_id from tasks where key='A-1'`)), [U.other]);
check('assignee cannot reassign', String(await as('user',`update tasks set assignee_id='${U.other}' where key='B-1'`)).startsWith('ERR'), true);
await as('user',`update tasks set status='done' where key='B-1'`);
check('assignee can update status', keys(await as('admin',`select status from tasks where key='B-1'`)), ['done']);
check('user cannot delete task', (await as('user',`delete from tasks where key='A-1' returning key`)).length, 0);
check('user cannot read invitations', keys(await as('user','select email from invitations')), []);
check('user cannot add self to secret project', String(await as('user',`insert into project_members values ('20000000-0000-0000-0000-000000000002','${U.user}')`)).startsWith('ERR'), true);
check('user cannot schedule meetings (view-only)', String(await as('user',`insert into meetings(tenant_id,organizer_id,title,starts_at) values ('10000000-0000-0000-0000-000000000001','${U.user}','My 1:1',now())`)).startsWith('ERR'), true);
check('user cannot fake organizer', String(await as('user',`insert into meetings(tenant_id,organizer_id,title,starts_at) values ('10000000-0000-0000-0000-000000000001','${U.admin}','fake',now())`)).startsWith('ERR'), true);
check('admin of other org cannot read MaVi profiles', keys(await as('outsider','select email from profiles')), ['x@o.com']);

// ---------- 008: teams, team lead, user comments/subtasks ----------
const T = '10000000-0000-0000-0000-000000000001';
const L2 = '00000000-0000-0000-0000-000000000011', S1 = '00000000-0000-0000-0000-000000000012';
await db.exec(`
insert into invitations(email,tenant_id,name,role) values ('saleslead@m.com','${T}','Sales Lead','lead'),('seller@m.com','${T}','Seller','user');
insert into auth.users values ('${L2}','saleslead@m.com'),('${S1}','seller@m.com');
insert into teams(id,tenant_id,name,lead_id) values ('40000000-0000-0000-0000-000000000001','${T}','Sales','${L2}'),('40000000-0000-0000-0000-000000000002','${T}','Admin team',null);
insert into team_members values ('40000000-0000-0000-0000-000000000001','${S1}');
insert into projects(id,tenant_id,key,name,lead_id,team_id) values ('20000000-0000-0000-0000-000000000003','${T}','S','Sales Q1','${U.admin}','40000000-0000-0000-0000-000000000001');
insert into tasks(tenant_id,project_id,key,title,assignee_id,subtasks,comments) values
 ('${T}','20000000-0000-0000-0000-000000000003','S-1','call clients','${S1}','[{"id":"a","title":"list","completed":false}]','[{"id":"c1","userId":"${U.admin}","content":"start"}]'),
 ('${T}','20000000-0000-0000-0000-000000000003','S-2','admin only','${U.admin}','[]','[]');
`);
U.saleslead = L2; U.seller = S1;
check('team lead sees all tasks of team projects', keys(await as('saleslead','select key from tasks')), ['S-1','S-2']);
check('team lead does not see other teams work', keys(await as('saleslead','select name from projects')), ['Sales Q1']);
check('team lead sees team member details', keys(await as('saleslead','select email from profiles')), ['saleslead@m.com','seller@m.com']);
check('normal lead does not see sales tasks', keys(await as('lead','select key from tasks')), ['A-1']);
check('seller sees only own task', keys(await as('seller','select key from tasks')), ['S-1']);
check('everyone sees team names', keys(await as('seller','select name from teams')), ['Admin team','Sales']);
check('user cannot create a team', String(await as('seller',`insert into teams(tenant_id,name) values ('${T}','Hackers')`)).startsWith('ERR'), true);
check('user cannot join a team', String(await as('seller',`insert into team_members values ('40000000-0000-0000-0000-000000000002','${S1}')`)).startsWith('ERR'), true);
await as('seller',`update tasks set status='in_progress' where key='S-1'`);
check('user moves own task', keys(await as('admin',`select status from tasks where key='S-1'`)), ['in_progress']);
check('user cannot block', String(await as('seller',`update tasks set status='blocked' where key='S-1'`)).startsWith('ERR'), true);
await as('seller',`update tasks set comments = comments || '[{"id":"c2","userId":"${S1}","content":"done half"}]' where key='S-1'`);
check('user adds own comment', keys(await as('admin',`select jsonb_array_length(comments) from tasks where key='S-1'`)), [2]);
check('user cannot fake comment author', String(await as('seller',`update tasks set comments = comments || '[{"id":"c3","userId":"${U.admin}","content":"x"}]' where key='S-1'`)).startsWith('ERR'), true);
check('user cannot remove comments', String(await as('seller',`update tasks set comments = '[]' where key='S-1'`)).startsWith('ERR'), true);
await as('seller',`update tasks set subtasks='[{"id":"a","title":"list","completed":true}]' where key='S-1'`);
check('user ticks subtask', keys(await as('admin',`select subtasks->0->>'completed' from tasks where key='S-1'`)), ['true']);
check('user cannot rename subtask', String(await as('seller',`update tasks set subtasks='[{"id":"a","title":"hacked","completed":true}]' where key='S-1'`)).startsWith('ERR'), true);
check('user cannot change points', String(await as('seller',`update tasks set story_points=1 where key='S-1'`)).startsWith('ERR'), true);
await as('saleslead',`update tasks set story_points=8 where key='S-2'`);
check('team lead manages team tasks', keys(await as('admin',`select story_points from tasks where key='S-2'`)), [8]);
await as('saleslead',`insert into sprints(tenant_id,project_id,name,start_date,end_date) values ('${T}','20000000-0000-0000-0000-000000000003','Sales sprint','2027-01-01','2027-01-14')`);
check('team lead creates team sprint', keys(await as('admin',`select name from sprints`)), ['Sales sprint']);
check('team lead cannot touch other project', String(await as('saleslead',`insert into tasks(tenant_id,project_id,key,title) values ('${T}','20000000-0000-0000-0000-000000000001','A-9','x')`)).startsWith('ERR'), true);

// ---------- 009: team members open their team's projects ----------
const S2 = '00000000-0000-0000-0000-000000000013';
await db.exec(`insert into invitations(email,tenant_id,name,role) values ('newseller@m.com','${T}','New Seller','user');
insert into auth.users values ('${S2}','newseller@m.com');`);
U.newseller = S2;
check('not yet in team: no sales project', keys(await as('newseller','select name from projects')), []);
await db.exec(`insert into team_members values ('40000000-0000-0000-0000-000000000001','${S2}');
insert into tasks(tenant_id,project_id,key,title,assignee_id) values ('${T}','20000000-0000-0000-0000-000000000003','S-3','new seller task','${S2}');`);
check('team member sees team project', keys(await as('newseller','select name from projects')), ['Sales Q1']);
check('team member still sees only own tasks', keys(await as('newseller','select key from tasks')), ['S-3']);

// ---------- 010: timesheet ----------
const isErr = r => String(r).startsWith('ERR');
check('seller checks in', isErr(await as('seller','select check_in()')), false);
check('cannot check in twice', isErr(await as('seller','select check_in()')), true);
check('cannot check out before... (checked in, so ok)', isErr(await as('seller','select check_out()')), false);
check('cannot check out twice', isErr(await as('seller','select check_out()')), true);
check('user cannot write attendance directly', isErr(await as('seller',`insert into attendance(tenant_id,user_id,work_date,check_in) values ('${T}','${S1}','2020-01-01',now())`)), true);
check('user cannot fake check-in time', isErr(await as('seller',`update attendance set check_in = now() - interval '3 hours'`)) || keys(await as('admin',`select (check_in > now() - interval '1 minute') from attendance where user_id='${S1}'`))[0] === true, true);
await as('newseller','select check_in()');
check('team lead sees team attendance', (await as('saleslead','select user_id from attendance')).length, 2);
check('other lead sees none', (await as('lead','select user_id from attendance')).length, 0);
check('user sees only own attendance', (await as('seller','select user_id from attendance')).length, 1);
check('admin sees all attendance', (await as('admin','select user_id from attendance')).length, 2);
check('admin corrects attendance', isErr(await as('admin',`update attendance set note='fixed', edited_by='${U.admin}' where user_id='${S1}'`)), false);
// leave (Mon 2027-03-01 .. Fri 2027-03-05 = 5 working days, Sunday off)
check('apply casual leave', isErr(await as('seller',`select apply_leave('casual','2027-03-01','2027-03-05',false,'trip')`)), false);
check('days counted (5)', keys(await as('seller',`select days::int from leave_requests`)), [5]);
check('overlapping leave refused', isErr(await as('seller',`select apply_leave('sick','2027-03-03','2027-03-03',false,'x')`)), true);
check('user cannot approve', isErr(await as('seller',`select decide_leave(id,true,'') from leave_requests`)), true);
check('team lead cannot approve', isErr(await as('saleslead',`select decide_leave(id,true,'') from leave_requests`)), true);
check('team lead sees team leave', (await as('saleslead','select id from leave_requests')).length, 1);
check('user cannot edit leave directly', isErr(await as('seller',`update leave_requests set status='approved'`)) || keys(await as('admin','select status from leave_requests'))[0]==='pending', true);
check('admin approves', isErr(await as('admin',`select decide_leave(id,true,'ok') from leave_requests`)), false);
check('status approved', keys(await as('admin','select status from leave_requests')), ['approved']);
check('over balance refused (12 casual)', isErr(await as('seller',`select apply_leave('casual','2027-04-01','2027-04-12',false,'long')`)), true);
check('unpaid has no limit', isErr(await as('seller',`select apply_leave('unpaid','2027-04-01','2027-04-12',false,'long')`)), false);
check('cancel own pending', isErr(await as('seller',`select cancel_leave(id) from leave_requests where leave_type='unpaid'`)), false);
check('half day = 0.5', keys(await as('newseller',`select (apply_leave('sick','2027-05-03','2027-05-03',true,'dr')).days::float8`)), [0.5]);

// ---------- 011: task team ----------
await db.exec(`insert into tasks(tenant_id,project_id,key,title,assignee_id,team_id) values ('${T}','20000000-0000-0000-0000-000000000001','A-50','alpha task for sales','${S1}','40000000-0000-0000-0000-000000000001');`);
check('task team lead sees task in other project', keys(await as('saleslead',`select key from tasks where key='A-50'`)), ['A-50']);
await as('saleslead',`update tasks set title='renamed by sales lead' where key='A-50'`);
check('task team lead edits it', keys(await as('admin',`select title from tasks where key='A-50'`)), ['renamed by sales lead']);
check('user cannot change task team', isErr(await as('seller',`update tasks set team_id='40000000-0000-0000-0000-000000000002' where key='S-1'`)), true);

console.log(fails? fails+' FAILED':'ALL PASSED');
