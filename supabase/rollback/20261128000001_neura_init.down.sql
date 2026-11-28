-- Rollback for 20261128000001_neura_init.sql
-- DESTRUCTIVE: removes all NEURA AI application data. Export data first
-- (see docs/DEPLOYMENT.md "Backup and recovery") and obtain approval before running.

drop policy if exists user_files_select on storage.objects;
drop policy if exists user_files_insert on storage.objects;
drop policy if exists user_files_delete on storage.objects;
-- Objects in the bucket must be removed via the Storage API before the bucket can be deleted.
delete from storage.buckets where id = 'user-files';

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

drop table if exists public.uploaded_files cascade;
drop table if exists public.automation_rules cascade;
drop table if exists public.activity_logs cascade;
drop table if exists public.task_steps cascade;
drop table if exists public.tasks cascade;
drop table if exists public.oauth_states cascade;
drop table if exists public.connected_integrations cascade;
drop table if exists public.user_memories cascade;
drop table if exists public.messages cascade;
drop table if exists public.conversations cascade;
drop table if exists public.user_preferences cascade;
drop table if exists public.profiles cascade;

drop function if exists public.check_message_owner();
drop function if exists public.check_step_owner();
drop function if exists public.set_updated_at();
-- (20261128000002 is a privilege revoke; rolled back implicitly when the function is dropped.)
