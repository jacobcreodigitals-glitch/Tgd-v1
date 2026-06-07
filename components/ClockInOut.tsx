'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/utils/supabase/client';

interface DutySchedule {
  id: string;
  scheduled_date: string;
  start_time: string;
  end_time: string;
}

interface Props {
  schedule: DutySchedule | null;
  onAttendanceChange?: () => void | Promise<void>;
}

interface ActiveAttendance {
  id: string;
  clock_in: string;
  clock_out: string | null;
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(`2000-01-01T${value}`));
}

function formatElapsed(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

function getToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export default function ClockInOut({ schedule, onAttendanceChange }: Props) {
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeAttendance, setActiveAttendance] = useState<ActiveAttendance | null>(null);
  const [hasClockedIn, setHasClockedIn] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const isScheduledToday = useMemo(() => {
    if (!schedule) return false;
    return schedule.scheduled_date === getToday();
  }, [schedule]);

  const elapsedTime = activeAttendance ? formatElapsed(now - new Date(activeAttendance.clock_in).getTime()) : '00:00:00';
  const clockInDisabled = loading || !schedule || !isScheduledToday || hasClockedIn;
  const clockOutDisabled = loading || !activeAttendance;

  useEffect(() => {
    let cancelled = false;

    const loadAttendanceState = async () => {
      setStatus(null);
      setActiveAttendance(null);
      setHasClockedIn(false);

      if (!schedule || !isScheduledToday) return;

      try {
        const supabase = createClient();
        const { data: userData, error: userError } = await supabase.auth.getUser();

        if (userError || !userData?.user) {
          if (!cancelled) setStatus(userError?.message ?? 'Unable to verify user session.');
          return;
        }

        const { data, error } = await supabase
          .from('attendance_logs')
          .select('id, clock_in, clock_out')
          .eq('employee_id', userData.user.id)
          .eq('duty_schedule_id', schedule.id)
          .order('clock_in', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cancelled) return;

        if (error) {
          setStatus(error.message);
          return;
        }

        if (data?.clock_in) {
          setHasClockedIn(true);
          setActiveAttendance(data.clock_out ? null : (data as ActiveAttendance));
        }
      } catch (caughtError) {
        console.error('Load attendance state failed:', caughtError);
        if (!cancelled) setStatus('Unable to load clock-in status.');
      }
    };

    loadAttendanceState();

    return () => {
      cancelled = true;
    };
  }, [isScheduledToday, schedule]);

  useEffect(() => {
    if (!activeAttendance) return;

    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activeAttendance]);

  const handleClockIn = async () => {
    if (clockInDisabled) return;

    setLoading(true);
    setStatus(null);

    try {
      const supabase = createClient();
      const clockInTime = new Date().toISOString();

      const scheduledStart = schedule?.start_time ?? '09:00';
      const [h, m] = scheduledStart.split(':').map(Number);
      const scheduledDate = new Date();
      scheduledDate.setHours(h, m, 0, 0);
      const isLate = new Date(clockInTime).getTime() > scheduledDate.getTime() + 5 * 60 * 1000;

      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) {
        setStatus(userError?.message ?? 'Unable to verify user session.');
        return;
      }

      const { data, error } = await supabase
        .from('attendance_logs')
        .insert([
          {
            employee_id: userData.user.id,
            duty_schedule_id: schedule?.id ?? null,
            clock_in: clockInTime,
            status: isLate ? 'late' : 'on_time',
          },
        ])
        .select('id, clock_in, clock_out')
        .single();

      if (error) {
        setStatus(error.message);
        return;
      }

      setHasClockedIn(true);
      setActiveAttendance(data as ActiveAttendance);
      setNow(Date.now());
      setStatus('Clocked in successfully.');
      await onAttendanceChange?.();
    } catch (caughtError) {
      console.error('Clock in failed:', caughtError);
      setStatus('Unable to clock in.');
    } finally {
      setLoading(false);
    }
  };

  const handleClockOut = async () => {
    if (clockOutDisabled) return;

    setLoading(true);
    setStatus(null);

    try {
      const supabase = createClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) {
        setStatus(userError?.message ?? 'Unable to verify user session.');
        return;
      }

      if (!activeAttendance?.id) {
        setStatus('No active clock-in found.');
        return;
      }

      const updateResult = await supabase
        .from('attendance_logs')
        .update({ clock_out: new Date().toISOString() })
        .eq('id', activeAttendance.id);

      if (updateResult.error) {
        setStatus(updateResult.error.message);
        return;
      }

      setActiveAttendance(null);
      setStatus('Clocked out successfully.');
      await onAttendanceChange?.();
    } catch (caughtError) {
      console.error('Clock out failed:', caughtError);
      setStatus('Unable to clock out.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-400">Time clock</p>
        <h2 className="mt-1 text-xl font-semibold">Clock in / out</h2>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950 p-4">
        {schedule ? (
          <>
            <p className="text-sm text-slate-400">Assigned shift</p>
            <p className="mt-1 text-lg font-semibold">{formatTime(schedule.start_time)} - {formatTime(schedule.end_time)}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-400">Assigned shift</p>
            <p className="mt-1 text-lg font-semibold">No shift today</p>
          </>
        )}
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950 p-4">
        <p className="text-sm text-slate-400">Elapsed time</p>
        <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">{elapsedTime}</p>
      </div>

      <div className="grid gap-3">
        <button
          type="button"
          onClick={handleClockIn}
          disabled={clockInDisabled}
          className="rounded-lg bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          {loading ? 'Working...' : 'Clock in'}
        </button>
        <button
          type="button"
          onClick={handleClockOut}
          disabled={clockOutDisabled}
          className="rounded-lg bg-orange-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
        >
          Clock out
        </button>
      </div>
      {!schedule ? <p className="text-sm text-slate-400">Clock-in opens when you have a shift scheduled for today.</p> : null}
      {schedule && !isScheduledToday ? <p className="text-sm text-slate-400">Clock-in is only available on the scheduled date.</p> : null}
      {hasClockedIn && !activeAttendance ? <p className="text-sm text-slate-400">This shift already has a clock-in record.</p> : null}
      {status ? <p className="rounded-lg border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-slate-200">{status}</p> : null}
    </div>
  );
}
