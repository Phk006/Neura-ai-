-- NEURA AI lease/RLS regression. Run only after migration 20261201000003_task_leases.sql.
-- Replace the test-user UUID below with an existing dedicated Auth test user; all fixture writes roll back.
-- No provider requests are made. Supabase editor role must be able to SET ROLE authenticated.
begin;
select set_config('request.jwt.claim.sub', 'REPLACE_WITH_DEDICATED_TEST_USER_UUID', true) as test_subject limit 1;
set local role authenticated;

do $$
declare
  tid uuid := gen_random_uuid();
  wid uuid := gen_random_uuid();
  sid uuid;
  n integer;
  original_subject text := current_setting('request.jwt.claim.sub');
begin
  insert into public.tasks(id, objective, intent, max_steps)
    values (tid, 'NEURA AI rollback-only lease regression', 'action', 8);

  update public.tasks set worker_token = wid, lease_expires_at = now() + interval '90 seconds'
    where id = tid and (lease_expires_at is null or lease_expires_at < now());
  get diagnostics n = row_count;
  assert n = 1, 'first lease claim failed';

  update public.tasks set worker_token = gen_random_uuid()
    where id = tid and lease_expires_at < now();
  get diagnostics n = row_count;
  assert n = 0, 'duplicate worker claimed live lease';

  select s.id into sid from public.neura_mutate_step(
    tid, wid, 'insert', null,
    jsonb_build_object('seq', 1, 'tool_name', 'test_write', 'tool_call_id', 'test_call',
      'permission', 'high', 'input', '{}'::jsonb, 'status', 'pending_approval',
      'idempotency_key', tid::text || ':test_call')
  ) s limit 1;
  assert sid is not null, 'owned step insertion failed';

  perform id from public.neura_mutate_step(tid, gen_random_uuid(), 'update', sid, '{"attempts":99}'::jsonb) limit 1;
  get diagnostics n = row_count;
  assert n = 0, 'wrong worker mutated step';

  perform id from public.neura_mutate_step(tid, wid, 'decide', sid, '{"status":"running"}'::jsonb) limit 1;
  get diagnostics n = row_count;
  assert n = 1, 'first approval decision failed';
  perform id from public.neura_mutate_step(tid, wid, 'decide', sid, '{"status":"running"}'::jsonb) limit 1;
  get diagnostics n = row_count;
  assert n = 0, 'approval replay succeeded';

  perform id from public.neura_mutate_step(tid, wid, 'update', sid,
    '{"status":"succeeded","verified":true,"output":{"ok":true},"attempts":1}'::jsonb) limit 1;
  get diagnostics n = row_count;
  assert n = 1, 'owned verified outcome failed';

  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  perform id from public.tasks where id = tid limit 1;
  get diagnostics n = row_count;
  assert n = 0, 'cross-user task read allowed';
  update public.tasks set objective = 'forbidden' where id = tid;
  get diagnostics n = row_count;
  assert n = 0, 'cross-user task write allowed';
  perform id from public.task_steps where id = sid limit 1;
  get diagnostics n = row_count;
  assert n = 0, 'cross-user step read allowed';
  perform id from public.neura_mutate_step(tid, wid, 'update', sid, '{"attempts":99}'::jsonb) limit 1;
  get diagnostics n = row_count;
  assert n = 0, 'cross-user RPC write allowed';

  perform set_config('request.jwt.claim.sub', original_subject, true);
  update public.tasks set lease_expires_at = now() - interval '1 second' where id = tid;
  update public.tasks set worker_token = gen_random_uuid(), lease_expires_at = now() + interval '90 seconds'
    where id = tid and lease_expires_at < now();
  get diagnostics n = row_count;
  assert n = 1, 'expired lease not reclaimed';
  perform id from public.neura_mutate_step(tid, wid, 'update', sid, '{"attempts":99}'::jsonb) limit 1;
  get diagnostics n = row_count;
  assert n = 0, 'stale worker changed step';

  update public.tasks set status = 'cancelled', worker_token = null, lease_expires_at = null where id = tid;
  perform id from public.neura_mutate_step(tid, wid, 'update', sid, '{"attempts":99}'::jsonb) limit 1;
  get diagnostics n = row_count;
  assert n = 0, 'cancelled task step mutation allowed';
end $$;

select 'PASS: lease claim/duplicate denial, owned insert, wrong-worker denial, approval/replay, verified outcome, cross-user task/step/RPC denial, stale takeover and cancellation guard; all fixtures rolled back' as result limit 1;
rollback;
