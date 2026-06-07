-- Fix "infinite recursion detected in policy for relation profiles".
--
-- Run this in the Supabase SQL editor for the project used by .env.local.
-- The key change is moving role checks into SECURITY DEFINER functions so RLS
-- policies do not query public.profiles while evaluating public.profiles.

create or replace function public.current_profile_role()
returns text
language sql
security definer
set search_path = public
stable
as $$
  select role::text
  from public.profiles
  where id = auth.uid()
  limit 1
$$;

create or replace function public.current_user_is_employer()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(public.current_profile_role() = 'employer', false)
$$;

grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.current_user_is_employer() to authenticated;

alter table public.profiles enable row level security;

do $$
declare
  policy_name text;
begin
  for policy_name in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
  loop
    execute format('drop policy if exists %I on public.profiles', policy_name);
  end loop;
end $$;

create policy "Users can read their own profile"
on public.profiles
for select
to authenticated
using (id = auth.uid());

create policy "Employers can read employee profiles"
on public.profiles
for select
to authenticated
using (public.current_user_is_employer() and role::text = 'employee');

create policy "Users can update their own profile"
on public.profiles
for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy "Users can insert their own profile"
on public.profiles
for insert
to authenticated
with check (id = auth.uid());

alter table public.duty_schedules enable row level security;

do $$
declare
  policy_name text;
begin
  for policy_name in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'duty_schedules'
  loop
    execute format('drop policy if exists %I on public.duty_schedules', policy_name);
  end loop;
end $$;

create policy "Employees can read their own schedules"
on public.duty_schedules
for select
to authenticated
using (employee_id = auth.uid());

create policy "Employers can manage schedules"
on public.duty_schedules
for all
to authenticated
using (public.current_user_is_employer())
with check (public.current_user_is_employer());

alter table public.attendance_logs enable row level security;

do $$
declare
  policy_name text;
begin
  for policy_name in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'attendance_logs'
  loop
    execute format('drop policy if exists %I on public.attendance_logs', policy_name);
  end loop;
end $$;

create policy "Employees can read their own attendance logs"
on public.attendance_logs
for select
to authenticated
using (employee_id = auth.uid());

create policy "Employees can create their own attendance logs"
on public.attendance_logs
for insert
to authenticated
with check (employee_id = auth.uid());

create policy "Employees can update their active attendance logs"
on public.attendance_logs
for update
to authenticated
using (employee_id = auth.uid())
with check (employee_id = auth.uid());

create policy "Employers can read attendance logs"
on public.attendance_logs
for select
to authenticated
using (public.current_user_is_employer());
