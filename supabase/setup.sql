-- CWMUN shared workspace setup
-- Run this whole script in Supabase Dashboard > SQL Editor.
-- Replace the example invitation code below with a long random code and keep it private.
create extension if not exists pgcrypto;

create table if not exists public.mun_workspaces (
  id uuid primary key default gen_random_uuid(),
  invite_code_hash text not null
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.mun_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.workspace_notes (
  workspace_id uuid not null references public.mun_workspaces(id) on delete cascade,
  note_id text not null,
  country text not null,
  status text not null,
  note text not null,
  updated text not null,
  primary key (workspace_id, note_id)
);

create table if not exists public.workspace_checklist (
  workspace_id uuid not null references public.mun_workspaces(id) on delete cascade,
  task_id text not null,
  completed boolean not null default false,
  primary key (workspace_id, task_id)
);

alter table public.mun_workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_notes enable row level security;
alter table public.workspace_checklist enable row level security;

drop policy if exists "Members can read own memberships" on public.workspace_members;
create policy "Members can read own memberships" on public.workspace_members
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Members can access shared notes" on public.workspace_notes;
create policy "Members can access shared notes" on public.workspace_notes
  for all to authenticated
  using (exists (select 1 from public.workspace_members m where m.workspace_id = workspace_notes.workspace_id and m.user_id = auth.uid()))
  with check (exists (select 1 from public.workspace_members m where m.workspace_id = workspace_notes.workspace_id and m.user_id = auth.uid()));

drop policy if exists "Members can access shared checklist" on public.workspace_checklist;
create policy "Members can access shared checklist" on public.workspace_checklist
  for all to authenticated
  using (exists (select 1 from public.workspace_members m where m.workspace_id = workspace_checklist.workspace_id and m.user_id = auth.uid()))
  with check (exists (select 1 from public.workspace_members m where m.workspace_id = workspace_checklist.workspace_id and m.user_id = auth.uid()));

create or replace function public.join_workspace(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target_workspace uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in is required';
  end if;
  select id into target_workspace
  from public.mun_workspaces
  where invite_code_hash = crypt(invite_code, invite_code_hash)
  limit 1;
  if target_workspace is null then
    raise exception 'Invalid invitation code';
  end if;
  if not exists (
    select 1 from public.workspace_members
    where workspace_id = target_workspace and user_id = auth.uid()
  ) and (
    select count(*) from public.workspace_members
    where workspace_id = target_workspace
  ) >= 2 then
    raise exception 'This workspace already has two delegates';
  end if;
  insert into public.workspace_members(workspace_id, user_id)
  values (target_workspace, auth.uid())
  on conflict do nothing;
  return target_workspace;
end;
$$;

revoke all on function public.join_workspace(text) from public;
grant execute on function public.join_workspace(text) to authenticated;

-- Create your shared workspace. Replace the code before running this line.
-- Use a unique random code of at least 32 characters. Both delegates enter the same code in the app.
insert into public.mun_workspaces(invite_code_hash)
values (crypt('REPLACE_WITH_YOUR_OWN_LONG_RANDOM_INVITE_CODE', gen_salt('bf')));

-- Enable Realtime for the two shared tables.
alter publication supabase_realtime add table public.workspace_notes;
alter publication supabase_realtime add table public.workspace_checklist;
