-- Big3 1RM & IPF GL Points Tracker - Supabase Schema
-- Run this in your Supabase project's SQL Editor.

-- 1. User profiles (user-chosen IDs)
create table if not exists public.profiles (
  user_id text primary key,
  sex text not null check (sex in ('male', 'female')),
  default_bodyweight numeric(5,2) not null check (default_bodyweight > 0),
  created_at timestamptz not null default now()
);

-- 2. Workout logs
create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(user_id) on delete cascade,
  workout_date date not null,
  lift text not null check (lift in ('squat', 'bench', 'deadlift')),
  bodyweight numeric(5,2) not null check (bodyweight > 0),
  sets jsonb not null default '[]'::jsonb,
  first_set_weight numeric(6,2) not null check (first_set_weight > 0),
  first_set_reps integer not null check (first_set_reps >= 1),
  first_set_rpe numeric(3,1) check (first_set_rpe >= 5 and first_set_rpe <= 10),
  estimated_1rm numeric(6,2) not null,
  actual_1rm numeric(6,2),
  ipf_points numeric(6,2) not null,
  formula_used text not null check (formula_used in ('oconner', 'epley')),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_logs_user_date
  on public.workout_logs (user_id, workout_date desc);

-- 3. Admin users table (links to Supabase Auth users)
create table if not exists public.admin_users (
  auth_uid uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

-- 4. Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.workout_logs enable row level security;
alter table public.admin_users enable row level security;

-- Helper function to check if current authenticated user is an admin
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.admin_users where auth_uid = auth.uid()
  );
$$;

-- Policies for profiles
-- Note: Since general users identify by a self-chosen user_id without auth.users,
-- anon clients can insert/select/update profiles.
-- For stricter production security, consider adding Supabase Anonymous Auth or PIN/password per user.
create policy "Allow public read profiles"
  on public.profiles for select
  using (true);

create policy "Allow public insert profiles"
  on public.profiles for insert
  with check (true);

create policy "Allow public update profiles"
  on public.profiles for update
  using (true);

-- Policies for workout_logs
create policy "Allow public read workout_logs"
  on public.workout_logs for select
  using (true);

create policy "Allow public insert workout_logs"
  on public.workout_logs for insert
  with check (true);

create policy "Allow public update workout_logs"
  on public.workout_logs for update
  using (true);

create policy "Allow public delete workout_logs"
  on public.workout_logs for delete
  using (true);

-- Policies for admin_users (only admins can view admin list)
create policy "Admins can read admin_users"
  on public.admin_users for select
  using (auth.uid() = auth_uid or public.is_admin());

-- 5. Grant table permissions to anon and authenticated roles
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to anon, authenticated;
grant select, insert, update, delete on public.workout_logs to anon, authenticated;
grant select on public.admin_users to authenticated;

-- After creating your admin user in Supabase Authentication -> Users,
-- register them as admin by running:
-- insert into public.admin_users (auth_uid, email) values ('<USER_UUID_FROM_AUTH>', 'admin@example.com');
