import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const sql = fs.readFileSync(process.argv[2], 'utf8');
await db.exec(`
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create role authenticated;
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
check('user sees project tasks + assigned', keys(await as('user','select key from tasks')), ['A-1','B-1']);
check('user cannot see secret project', keys(await as('user','select name from projects')), ['Alpha']);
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
check('user can schedule own meeting', String(await as('user',`insert into meetings(tenant_id,organizer_id,title,starts_at) values ('10000000-0000-0000-0000-000000000001','${U.user}','My 1:1',now())`)).startsWith('ERR'), false);
check('user cannot fake organizer', String(await as('user',`insert into meetings(tenant_id,organizer_id,title,starts_at) values ('10000000-0000-0000-0000-000000000001','${U.admin}','fake',now())`)).startsWith('ERR'), true);
check('admin of other org cannot read MaVi profiles', keys(await as('outsider','select email from profiles')), ['x@o.com']);
console.log(fails? fails+' FAILED':'ALL PASSED');
