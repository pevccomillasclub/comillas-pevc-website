-- Lock down the Deal Sprints catalog.
--
-- !! DO NOT RUN while the Board edits with an access code (current setup, Dec 2026).
-- !! Run it only together with Comillas SSO (see COMILLAS_SSO_SETUP.md); otherwise
-- !! the Board can no longer create, edit or delete sprints.
--
-- Run once in Supabase > SQL Editor, AFTER the new website version is live
-- (the old site wrote with the public key and will stop being able to edit).
--
-- Result:
--   * anyone can READ deal_sprints (the portal needs it)
--   * only signed-in users listed in board_members can INSERT / UPDATE / DELETE
--
-- Before this, the website wrote to deal_sprints with the public "publishable" key,
-- which is visible in the page source. Unless RLS already blocked it, anyone could
-- add, change or delete sprints with a single HTTP request, without any passcode.

-- 1. Board allow-list (manage it in Table Editor; not readable from the website)
create table if not exists public.board_members (
  email text primary key
);
alter table public.board_members enable row level security;
-- no policies on board_members: invisible to anon / authenticated clients

-- 2. Enforce RLS on the catalog and remove whatever policies existed
alter table public.deal_sprints enable row level security;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'deal_sprints'
  loop
    execute format('drop policy %I on public.deal_sprints', p.policyname);
  end loop;
end $$;

-- 3. Public read
create policy "deal_sprints public read"
  on public.deal_sprints for select
  to anon, authenticated
  using (true);

-- 4. Board-only writes
create or replace function public.is_board_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.board_members
    where lower(email) = lower(auth.jwt() ->> 'email')
  );
$$;

revoke all on function public.is_board_member() from public;
grant execute on function public.is_board_member() to anon, authenticated;

create policy "deal_sprints board insert"
  on public.deal_sprints for insert
  to authenticated
  with check (public.is_board_member());

create policy "deal_sprints board update"
  on public.deal_sprints for update
  to authenticated
  using (public.is_board_member())
  with check (public.is_board_member());

create policy "deal_sprints board delete"
  on public.deal_sprints for delete
  to authenticated
  using (public.is_board_member());

-- 5. Add the Board (their Comillas emails, exactly as Microsoft returns them), then run:
-- insert into public.board_members (email) values
--   ('nombre.apellido@alu.comillas.edu'),
--   ('otro.miembro@alu.comillas.edu');
--
-- Sign-in setup (Comillas SSO): see supabase/COMILLAS_SSO_SETUP.md.
-- Do NOT turn off "Allow new users to sign up": Comillas users are created on their
-- first sign-in. Instead disable the Email provider, so nobody can create
-- email/password accounts.
