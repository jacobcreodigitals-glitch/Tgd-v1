'use client';

import { useEffect, useMemo, useState } from 'react';
import { useCallback } from 'react';
import { createClient } from '@/utils/supabase/client';
import ClockInOut from '@/components/ClockInOut';
import LogoutButton from '@/components/LogoutButton';

interface DutySchedule {
  id: string;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  notes: string | null;
}

interface Profile {
  full_name: string | null;
  role: string | null;
}

interface AttendanceLog {
  id: string;
  duty_schedule_id: string | null;
  clock_in: string | null;
  clock_out: string | null;
}

function formatScheduleDate(value: string) {
  return new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${value}T00:00:00`));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(`2000-01-01T${value}`));
}

function getToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function getCurrentTime() {
  return new Date().toTimeString().slice(0, 5);
}

function isPastSchedule(schedule: DutySchedule) {
  const today = getToday();
  const currentTime = getCurrentTime();

  if (schedule.scheduled_date < today) return true;
  if (schedule.scheduled_date > today) return false;
  return schedule.end_time.slice(0, 5) <= currentTime;
}

export default function EmployeeDashboardPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [todaySchedule, setTodaySchedule] = useState<DutySchedule | null>(null);
  const [upcomingSchedules, setUpcomingSchedules] = useState<DutySchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const supabase = useMemo(() => createClient(), []);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const today = getToday();
      const { data: userData, error: userError } = await supabase.auth.getUser();

      if (userError || !userData?.user) {
        setError(userError?.message ?? 'Unable to verify user session.');
        return;
      }

      const [profileResult, scheduleResult] = await Promise.all([
        supabase.from('profiles').select('full_name, role').eq('id', userData.user.id).maybeSingle(),
        supabase
          .from('duty_schedules')
          .select('*')
          .eq('employee_id', userData.user.id)
          .gte('scheduled_date', today)
          .order('scheduled_date', { ascending: true })
          .order('start_time', { ascending: true })
          .limit(20),
      ]);

      if (profileResult.error) throw profileResult.error;
      if (scheduleResult.error) throw scheduleResult.error;

      const schedules = (scheduleResult.data ?? []) as DutySchedule[];
      const scheduleIds = schedules.map((schedule) => schedule.id);
      let attendanceLogs: AttendanceLog[] = [];

      if (scheduleIds.length > 0) {
        const attendanceResult = await supabase
          .from('attendance_logs')
          .select('id, duty_schedule_id, clock_in, clock_out')
          .eq('employee_id', userData.user.id)
          .in('duty_schedule_id', scheduleIds);

        if (attendanceResult.error) throw attendanceResult.error;
        attendanceLogs = (attendanceResult.data ?? []) as AttendanceLog[];
      }

      const attendanceBySchedule = new Map<string, AttendanceLog[]>();
      for (const log of attendanceLogs) {
        if (!log.duty_schedule_id) continue;
        const currentLogs = attendanceBySchedule.get(log.duty_schedule_id) ?? [];
        attendanceBySchedule.set(log.duty_schedule_id, [...currentLogs, log]);
      }

      const isScheduleCompleted = (schedule: DutySchedule) => {
        return (attendanceBySchedule.get(schedule.id) ?? []).some((log) => log.clock_in && log.clock_out);
      };

      const activeLog = attendanceLogs.find((log) => log.clock_in && !log.clock_out);
      const todaySchedules = schedules.filter((schedule) => schedule.scheduled_date === today);
      const activeSchedule = activeLog?.duty_schedule_id
        ? schedules.find((schedule) => schedule.id === activeLog.duty_schedule_id) ?? null
        : null;
      const nextTodaySchedule = todaySchedules.find((schedule) => !isScheduleCompleted(schedule) && !isPastSchedule(schedule)) ?? null;
      const visibleSchedules = schedules.filter((schedule) => !isScheduleCompleted(schedule) && !isPastSchedule(schedule));

      setProfile(profileResult.data ?? null);
      setTodaySchedule(activeSchedule ?? nextTodaySchedule);
      setUpcomingSchedules(visibleSchedules);
    } catch (caughtError) {
      console.error('Load employee dashboard failed:', caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to load today's schedule.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-4 border-b border-slate-800 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium uppercase text-emerald-300">Employee workspace</p>
            <h1 className="mt-2 text-3xl font-semibold">My schedule and time clock</h1>
            <p className="mt-2 text-slate-400">
              {profile?.full_name ? `Signed in as ${profile.full_name}.` : 'View your shift and record your attendance.'}
            </p>
          </div>
          <LogoutButton />
        </header>

        {error ? <div className="rounded-lg border border-rose-600 bg-rose-950/70 p-4 text-sm text-rose-100">{error}</div> : null}

        {loading ? (
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-8 text-slate-400">Loading dashboard...</div>
        ) : (
          <section className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <div className="space-y-6">
              <div className="rounded-lg border border-slate-800 bg-slate-900 p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm text-slate-400">Today</p>
                    <h2 className="mt-1 text-2xl font-semibold">{formatScheduleDate(getToday())}</h2>
                  </div>
                  <span className="w-fit rounded bg-slate-800 px-3 py-2 text-sm text-slate-200">{todaySchedule ? 'Scheduled' : 'No shift'}</span>
                </div>

                {todaySchedule ? (
                  <div className="mt-8 grid gap-4 sm:grid-cols-3">
                    <div>
                      <p className="text-sm text-slate-400">Start</p>
                      <p className="mt-1 text-2xl font-semibold">{formatTime(todaySchedule.start_time)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">End</p>
                      <p className="mt-1 text-2xl font-semibold">{formatTime(todaySchedule.end_time)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Notes</p>
                      <p className="mt-1 text-slate-200">{todaySchedule.notes ?? '-'}</p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-8 text-slate-400">No schedule found for today.</p>
                )}
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900 p-6">
                <h2 className="text-xl font-semibold">Upcoming schedule</h2>
                {upcomingSchedules.length === 0 ? (
                  <p className="mt-4 text-slate-400">No upcoming shifts assigned.</p>
                ) : (
                  <div className="mt-5 divide-y divide-slate-800">
                    {upcomingSchedules.map((schedule) => (
                      <div key={schedule.id} className="grid gap-3 py-4 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                        <div>
                          <p className="font-medium">{formatScheduleDate(schedule.scheduled_date)}</p>
                          <p className="text-sm text-slate-400">{schedule.notes ?? 'No notes'}</p>
                        </div>
                        <p className="text-slate-200">{formatTime(schedule.start_time)}</p>
                        <p className="text-slate-200">{formatTime(schedule.end_time)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <aside className="rounded-lg border border-slate-800 bg-slate-900 p-6">
              <ClockInOut schedule={todaySchedule} onAttendanceChange={loadDashboard} />
            </aside>
          </section>
        )}
      </div>
    </main>
  );
}
