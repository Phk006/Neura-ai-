-- NEURA AI — initial schema (Supabase Postgres)
-- Every table is owned by auth.users via user_id and protected by Row Level Security.
-- Rollback: supabase/rollback/20261128000001_neura_init.down.sql

create extension if not exists pgcrypto;

-- Shared updated_at trigger
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ------------------------------------------------------------ profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

-- ------------------------------------------------------------ preferences
create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  voice_auto_speak boolean not null default true,
  voice_rate integer not null default 100 check (voice_rate between 50 and 200),
  voice_lang text not null default 'en-US' check (char_length(voice_lang) <= 16),
  max_steps integer not null default 8 check (max_steps between 1 and 20),
  require_approval_medium boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------ conversations / messages
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_user_updated_idx on public.conversations (user_id, updated_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 200000),
  task_id uuid,
  created_at timestamptz not null default now()
);
create index messages_conv_created_idx on public.messages (conversation_id, created_at);

-- ------------------------------------------------------------ memory
create table public.user_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category text not null check (category in ('preference', 'project', 'saved_info', 'workflow', 'instruction')),
  content text not null check (char_length(content) between 1 and 2000),
  source text not null default 'user' check (source in ('user', 'assistant')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index user_memories_user_cat_idx on public.user_memories (user_id, category, updated_at desc);

-- ------------------------------------------------------------ integrations
create table public.connected_integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  provider text not null check (provider in ('google', 'notion', 'github', 'vercel')),
  account_label text,
  scopes text,
  access_token_enc text not null,   -- AES-256-GCM ciphertext; key lives only on the server
  refresh_token_enc text,
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'error', 'revoked')),
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create table public.oauth_states (
  state text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  provider text not null check (provider in ('google', 'notion', 'github', 'vercel')),
  redirect_uri text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index oauth_states_user_idx on public.oauth_states (user_id);

-- ------------------------------------------------------------ tasks / steps
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  objective text not null check (char_length(objective) <= 4000),
  intent text not null,
  plan jsonb not null default '[]'::jsonb,
  status text not null default 'running'
    check (status in ('running', 'awaiting_approval', 'completed', 'failed', 'cancelled')),
  step_count integer not null default 0,
  max_steps integer not null default 8 check (max_steps between 1 and 20),
  state jsonb,
  result text,
  error text check (char_length(error) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index tasks_user_created_idx on public.tasks (user_id, created_at desc);
create index tasks_user_status_idx on public.tasks (user_id, status);

create table public.task_steps (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  seq integer not null,
  tool_name text not null,
  tool_call_id text not null,
  permission text not null check (permission in ('low', 'medium', 'high')),
  input jsonb,
  output jsonb,
  status text not null
    check (status in ('pending_approval', 'running', 'succeeded', 'failed', 'rejected', 'skipped')),
  attempts integer not null default 0,
  idempotency_key text not null unique,
  verified boolean not null default false,
  error text check (char_length(error) <= 1000),
  duration_ms integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index task_steps_task_seq_idx on public.task_steps (task_id, seq);
create index task_steps_user_status_idx on public.task_steps (user_id, status);

-- ------------------------------------------------------------ activity (append-only audit)
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (char_length(type) <= 48),
  summary text not null check (char_length(summary) <= 500),
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  task_id uuid,
  request_id text,
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_user_created_idx on public.activity_logs (user_id, created_at desc);

-- ------------------------------------------------------------ automation rules (schema only; feature not yet implemented)
create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) <= 120),
  trigger jsonb not null,
  action jsonb not null,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index automation_rules_user_idx on public.automation_rules (user_id);

-- ------------------------------------------------------------ uploaded files (metadata; bytes in Storage)
create table public.uploaded_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  filename text not null check (char_length(filename) <= 255),
  mime_type text not null,
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  storage_path text not null unique,
  extracted_text text,
  text_length integer not null default 0,
  status text not null check (status in ('ready', 'failed')),
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now()
);
create index uploaded_files_user_created_idx on public.uploaded_files (user_id, created_at desc);

-- ------------------------------------------------------------ updated_at triggers
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
create trigger prefs_updated before update on public.user_preferences for each row execute function public.set_updated_at();
create trigger conversations_updated before update on public.conversations for each row execute function public.set_updated_at();
create trigger memories_updated before update on public.user_memories for each row execute function public.set_updated_at();
create trigger integrations_updated before update on public.connected_integrations for each row execute function public.set_updated_at();
create trigger tasks_updated before update on public.tasks for each row execute function public.set_updated_at();
create trigger steps_updated before update on public.task_steps for each row execute function public.set_updated_at();
create trigger automation_updated before update on public.automation_rules for each row execute function public.set_updated_at();

-- ------------------------------------------------------------ Row Level Security
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.user_memories enable row level security;
alter table public.connected_integrations enable row level security;
alter table public.oauth_states enable row level security;
alter table public.tasks enable row level security;
alter table public.task_steps enable row level security;
alter table public.activity_logs enable row level security;
alter table public.automation_rules enable row level security;
alter table public.uploaded_files enable row level security;

-- profiles: read/update own row (insert via trigger only)
create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy prefs_select on public.user_preferences for select to authenticated using (user_id = (select auth.uid()));
create policy prefs_insert on public.user_preferences for insert to authenticated with check (user_id = (select auth.uid()));
create policy prefs_update on public.user_preferences for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Owner-only CRUD tables
do $$
declare t text;
begin
  foreach t in array array['conversations', 'messages', 'user_memories', 'connected_integrations',
                           'oauth_states', 'tasks', 'task_steps', 'automation_rules', 'uploaded_files']
  loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- messages must reference a conversation owned by the same user
create or replace function public.check_message_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations c where c.id = new.conversation_id and c.user_id = new.user_id) then
    raise exception 'conversation does not belong to user';
  end if;
  return new;
end $$;
create trigger messages_owner_check before insert or update on public.messages
  for each row execute function public.check_message_owner();

create or replace function public.check_step_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.tasks t where t.id = new.task_id and t.user_id = new.user_id) then
    raise exception 'task does not belong to user';
  end if;
  return new;
end $$;
create trigger task_steps_owner_check before insert or update on public.task_steps
  for each row execute function public.check_step_owner();

-- activity_logs: append-only for users (no update/delete policies)
create policy activity_select on public.activity_logs for select to authenticated using (user_id = (select auth.uid()));
create policy activity_insert on public.activity_logs for insert to authenticated with check (user_id = (select auth.uid()));

-- No anonymous access to any table
revoke all on all tables in schema public from anon;

-- ------------------------------------------------------------ Storage: private bucket, per-user folders
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-files', 'user-files', false, 10485760,
        array['application/pdf', 'text/plain', 'text/csv',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

create policy user_files_select on storage.objects for select to authenticated
  using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
