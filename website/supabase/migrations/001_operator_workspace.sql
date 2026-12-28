-- Optional Supabase Schema — Free-Tier-First Operator Workspace
-- Only needed when NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY are configured.
-- Public read-only demo routes (/ and /mission-control) work without authentication.

create table if not exists public.saved_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id integer not null,
  scenario_epoch text not null,
  label text,
  created_at timestamptz not null default now()
);

alter table public.saved_alerts enable row level security;

create policy "Users read own saved alerts"
  on public.saved_alerts for select
  using (auth.uid() = user_id);

create policy "Users insert own saved alerts"
  on public.saved_alerts for insert
  with check (auth.uid() = user_id);

create policy "Users delete own saved alerts"
  on public.saved_alerts for delete
  using (auth.uid() = user_id);

create table if not exists public.operator_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  default_filter text not null default 'actionable',
  show_ground_truth boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.operator_preferences enable row level security;

create policy "Users manage own preferences"
  on public.operator_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
