-- Run once in the Supabase SQL Editor.
create table if not exists public.nyx_user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.nyx_user_data enable row level security;
drop policy if exists "Users can read their own NYX data" on public.nyx_user_data;
drop policy if exists "Users can insert their own NYX data" on public.nyx_user_data;
drop policy if exists "Users can update their own NYX data" on public.nyx_user_data;
create policy "Users can read their own NYX data"
  on public.nyx_user_data to authenticated for select using (auth.uid() = user_id);
create policy "Users can insert their own NYX data"
  on public.nyx_user_data to authenticated for insert with check (auth.uid() = user_id);
create policy "Users can update their own NYX data"
  on public.nyx_user_data to authenticated for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Allow signed-in users to reach the table. Row Level Security above
-- still restricts every operation to the user's own user_id.
grant usage on schema public to authenticated;
grant select, insert, update on table public.nyx_user_data to authenticated;
