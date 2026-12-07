drop function if exists public.neura_mutate_step(uuid, uuid, text, uuid, jsonb);
drop index if exists public.tasks_stale_running_lease_idx;
drop index if exists public.tasks_user_lease_idx;
alter table public.tasks
  drop column if exists worker_token,
  drop column if exists lease_expires_at;
