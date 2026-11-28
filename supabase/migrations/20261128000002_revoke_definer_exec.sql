-- Signup trigger function must not be callable through PostgREST RPC.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
