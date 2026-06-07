-- Harden attendance data integrity.
--
-- Run this in the Supabase SQL editor after reviewing duplicates.
-- If the unique index fails, remove or merge duplicate attendance rows for the
-- same employee_id + duty_schedule_id first, then run this script again.

select employee_id, duty_schedule_id, count(*) as duplicate_count
from public.attendance_logs
where duty_schedule_id is not null
group by employee_id, duty_schedule_id
having count(*) > 1;

create unique index if not exists attendance_logs_one_per_employee_schedule
on public.attendance_logs (employee_id, duty_schedule_id)
where duty_schedule_id is not null;

create or replace function public.validate_attendance_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  schedule_employee uuid;
  schedule_date date;
  schedule_start time;
  schedule_end time;
  scheduled_start_at timestamptz;
begin
  if tg_op = 'INSERT' then
    if new.employee_id <> auth.uid() then
      raise exception 'Employees can only create their own attendance logs.';
    end if;

    if new.duty_schedule_id is null then
      raise exception 'Attendance logs must be attached to a schedule.';
    end if;

    select employee_id, scheduled_date, start_time, end_time
    into schedule_employee, schedule_date, schedule_start, schedule_end
    from public.duty_schedules
    where id = new.duty_schedule_id;

    if schedule_employee is null then
      raise exception 'Schedule was not found.';
    end if;

    if schedule_employee <> new.employee_id then
      raise exception 'Schedule does not belong to this employee.';
    end if;

    if schedule_end <= schedule_start then
      raise exception 'Overnight schedules are not supported.';
    end if;

    if new.clock_in is null then
      raise exception 'Clock-in time is required.';
    end if;

    if (new.clock_in at time zone 'Asia/Manila')::date <> schedule_date then
      raise exception 'Clock-in must happen on the scheduled date.';
    end if;

    if (new.clock_in at time zone 'Asia/Manila')::time >= schedule_end then
      raise exception 'Clock-in is closed after the scheduled end time.';
    end if;

    if new.clock_out is not null then
      raise exception 'Clock-out must be recorded with an update.';
    end if;

    scheduled_start_at := (schedule_date + schedule_start) at time zone 'Asia/Manila';
    new.status := case
      when new.clock_in > scheduled_start_at + interval '5 minutes' then 'late'
      else 'on_time'
    end;
  end if;

  if tg_op = 'UPDATE' then
    if old.clock_out is not null then
      raise exception 'Completed attendance logs cannot be changed.';
    end if;

    if new.employee_id <> old.employee_id
      or new.duty_schedule_id is distinct from old.duty_schedule_id
      or new.clock_in is distinct from old.clock_in
      or new.status is distinct from old.status then
      raise exception 'Only clock-out can be updated.';
    end if;

    if new.clock_out is null then
      raise exception 'Clock-out time is required.';
    end if;

    if new.clock_out < old.clock_in then
      raise exception 'Clock-out cannot be earlier than clock-in.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists validate_attendance_log_before_write on public.attendance_logs;

create trigger validate_attendance_log_before_write
before insert or update on public.attendance_logs
for each row
execute function public.validate_attendance_log();

drop policy if exists "Employees can create their own attendance logs" on public.attendance_logs;
drop policy if exists "Employees can update their active attendance logs" on public.attendance_logs;

create policy "Employees can create their own attendance logs"
on public.attendance_logs
for insert
to authenticated
with check (
  employee_id = auth.uid()
  and duty_schedule_id is not null
  and exists (
    select 1
    from public.duty_schedules
    where duty_schedules.id = attendance_logs.duty_schedule_id
      and duty_schedules.employee_id = auth.uid()
  )
);

create policy "Employees can update their active attendance logs"
on public.attendance_logs
for update
to authenticated
using (
  employee_id = auth.uid()
  and clock_out is null
)
with check (
  employee_id = auth.uid()
  and clock_out is not null
);
