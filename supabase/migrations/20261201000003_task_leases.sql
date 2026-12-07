-- Task worker leases for crash-safe, user-owned resumable agent runs.
-- RLS policies remain owner-only; these columns are not exposed to public task payloads.
alter table public.tasks
  add column if not exists worker_token uuid,
  add column if not exists lease_expires_at timestamptz;

create index if not exists tasks_stale_running_lease_idx
  on public.tasks (lease_expires_at, user_id)
  where status = 'running';

create index if not exists tasks_user_lease_idx
  on public.tasks (user_id, status, lease_expires_at);

-- Lock the parent task in the SAME transaction as a step mutation. A separate
-- SELECT followed by UPDATE has a TOCTOU race with cancellation/lease takeover.
create or replace function public.neura_mutate_step(
  p_task_id uuid, p_worker_token uuid, p_mode text,
  p_step_id uuid default null, p_data jsonb default '{}'::jsonb
) returns setof public.task_steps
language plpgsql security invoker set search_path = '' as $$
declare
  owned_task public.tasks%rowtype;
  previous public.task_steps%rowtype;
  patched public.task_steps%rowtype;
begin
  select t.* into owned_task from public.tasks t
    where t.id = p_task_id and t.user_id = auth.uid()
      and t.status = 'running' and t.worker_token = p_worker_token
      and t.lease_expires_at > clock_timestamp()
    for update;
  if not found then return; end if;
  if p_mode = 'insert' then
    return query insert into public.task_steps
      (task_id, user_id, seq, tool_name, tool_call_id, permission, input, status, idempotency_key)
    values (p_task_id, auth.uid(), (p_data->>'seq')::integer,
      p_data->>'tool_name', p_data->>'tool_call_id', p_data->>'permission',
      p_data->'input', p_data->>'status', p_data->>'idempotency_key')
    returning *;
  elsif p_mode in ('update', 'decide') then
    select s.* into previous from public.task_steps s
      where s.id = p_step_id and s.task_id = p_task_id and s.user_id = auth.uid()
      for update;
    if not found then return; end if;
    if p_mode = 'decide' then
      if previous.status <> 'pending_approval' or p_data->>'status' not in ('running', 'rejected') then return; end if;
      return query update public.task_steps s set status = p_data->>'status'
        where s.id = previous.id returning s.*;
    else
      if exists (select 1 from jsonb_object_keys(p_data) k
        where k not in ('status', 'output', 'verified', 'attempts', 'error', 'duration_ms')) then
        raise exception 'Unsupported step patch field';
      end if;
      patched := jsonb_populate_record(previous, p_data);
      return query update public.task_steps s set
        status = patched.status, output = patched.output, verified = patched.verified,
        attempts = patched.attempts, error = patched.error, duration_ms = patched.duration_ms
        where s.id = previous.id returning s.*;
    end if;
  else
    raise exception 'Unsupported step mutation mode';
  end if;
end $$;
revoke all on function public.neura_mutate_step(uuid, uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.neura_mutate_step(uuid, uuid, text, uuid, jsonb) to authenticated;
