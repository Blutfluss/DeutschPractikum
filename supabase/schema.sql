create table if not exists public.wortgarten_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{"words":[],"grammar":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.wortgarten_data enable row level security;

drop policy if exists "Users can read their Wortgarten data" on public.wortgarten_data;
create policy "Users can read their Wortgarten data"
  on public.wortgarten_data for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their Wortgarten data" on public.wortgarten_data;
create policy "Users can insert their Wortgarten data"
  on public.wortgarten_data for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their Wortgarten data" on public.wortgarten_data;
create policy "Users can update their Wortgarten data"
  on public.wortgarten_data for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on public.wortgarten_data to authenticated;
