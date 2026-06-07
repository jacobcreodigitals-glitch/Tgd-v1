'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import ExportCSV from '@/components/ExportCSV';
import LogoutButton from '@/components/LogoutButton';

interface Employee {
  id: string;
  full_name: string | null;
}

interface AttendanceLog {
  id: string;
  employee_id: string;
  duty_schedule_id: string | null;
  clock_in: string | null;
  clock_out: string | null;
  status: string | null;
}

interface DutySchedule {
  id: string;
  employee_id: string;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  notes: string | null;
}

interface AttendanceSchedule {
  id: string;
  scheduled_date: string;
  end_time: string;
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

function getDateRange(value: string) {
  const start = new Date(`${value}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  return {
    start: start.toISOString(),
  end: end.toISOString(),
  };
}

function isTimestampInRange(value: string | null, range: { start: string; end: string }) {
  if (!value) return false;

  const time = new Date(value).getTime();
  return time >= new Date(range.start).getTime() && time < new Date(range.end).getTime();
}

function isLogInDateRange(log: AttendanceLog, range: { start: string; end: string }) {
  return isTimestampInRange(log.clock_in, range) || isTimestampInRange(log.clock_out, range);
}

function isPastSchedule(schedule: DutySchedule) {
  const today = getToday();
  const currentTime = getCurrentTime();

  if (schedule.scheduled_date < today) return true;
  if (schedule.scheduled_date > today) return false;
  return schedule.end_time.slice(0, 5) <= currentTime;
}

function formatDateTime(value: string | null) {
  if (!value) return '-';
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
  }).format(new Date(`${value}T00:00:00`));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(`2000-01-01T${value}`));
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
}

function getClockOutStatus(log: AttendanceLog, schedule: AttendanceSchedule | undefined) {
  if (!log.clock_out) return 'Pending';
  if (!schedule) return 'No schedule';

  const scheduledEnd = new Date(`${schedule.scheduled_date}T${schedule.end_time}`);
  const clockOut = new Date(log.clock_out);
  const overtimeGraceMs = 5 * 60 * 1000;

  if (clockOut.getTime() < scheduledEnd.getTime()) return 'Early out';
  if (clockOut.getTime() <= scheduledEnd.getTime() + overtimeGraceMs) return 'On time out';
  return 'Overtime';
}

export default function EmployerDashboardPage() {
  const supabase = useMemo(() => createClient(), []);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [activeClockInCount, setActiveClockInCount] = useState(0);
  const [attendanceSchedules, setAttendanceSchedules] = useState<Record<string, AttendanceSchedule>>({});
  const [schedules, setSchedules] = useState<DutySchedule[]>([]);
  const [pastSchedules, setPastSchedules] = useState<DutySchedule[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [scheduledDate, setScheduledDate] = useState(getToday());
  const [pastScheduleDate, setPastScheduleDate] = useState(getToday());
  const [attendanceDate, setAttendanceDate] = useState(getToday());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [notes, setNotes] = useState('');
  const [scheduleTab, setScheduleTab] = useState<'upcoming' | 'past'>('upcoming');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingScheduleId, setDeletingScheduleId] = useState<string | null>(null);

  const employeeNames = useMemo(() => {
    return new Map(employees.map((employee) => [employee.id, employee.full_name ?? 'Unnamed employee']));
  }, [employees]);

  const csvRows = useMemo(() => {
    return logs.map((log) => ({
      id: log.id,
      employee: employeeNames.get(log.employee_id) ?? log.employee_id,
      clockIn: formatDateTime(log.clock_in),
      clockOut: formatDateTime(log.clock_out),
      status: log.status ?? 'pending',
      outStatus: getClockOutStatus(log, log.duty_schedule_id ? attendanceSchedules[log.duty_schedule_id] : undefined),
    }));
  }, [attendanceSchedules, employeeNames, logs]);

  const loadAttendanceSchedules = async (attendanceLogs: AttendanceLog[]) => {
    const scheduleIds = Array.from(new Set(attendanceLogs.map((log) => log.duty_schedule_id).filter(Boolean))) as string[];
    if (scheduleIds.length === 0) return;

    const { data, error } = await supabase
      .from('duty_schedules')
      .select('id, scheduled_date, end_time')
      .in('id', scheduleIds);

    if (error) throw error;

    setAttendanceSchedules((current) => ({
      ...current,
      ...Object.fromEntries((data ?? []).map((schedule) => [schedule.id, schedule as AttendanceSchedule])),
    }));
  };

  const completedForSelectedDate = logs.filter((log) => log.clock_in && log.clock_out).length;

  useEffect(() => {
    const loadDashboard = async () => {
      setLoading(true);
      setError(null);
      try {
        const attendanceRange = getDateRange(attendanceDate);
        const [employeeResult, logResult, activeLogResult, scheduleResult, pastResult] = await Promise.all([
          supabase.from('profiles').select('id, full_name').eq('role', 'employee').order('full_name', { ascending: true }),
          supabase
            .from('attendance_logs')
            .select('*')
            .or(`and(clock_in.gte.${attendanceRange.start},clock_in.lt.${attendanceRange.end}),and(clock_out.gte.${attendanceRange.start},clock_out.lt.${attendanceRange.end})`)
            .order('clock_in', { ascending: false })
            .limit(50),
          supabase
            .from('attendance_logs')
            .select('id', { count: 'exact', head: true })
            .not('clock_in', 'is', null)
            .is('clock_out', null),
          supabase.from('duty_schedules').select('*').gte('scheduled_date', getToday()).order('scheduled_date', { ascending: true }).order('start_time', { ascending: true }).limit(50),
          supabase.from('duty_schedules').select('*').eq('scheduled_date', pastScheduleDate).order('start_time', { ascending: true }),
        ]);

        if (employeeResult.error) throw employeeResult.error;
        if (logResult.error) throw logResult.error;
        if (activeLogResult.error) throw activeLogResult.error;
        if (scheduleResult.error) throw scheduleResult.error;
        if (pastResult.error) throw pastResult.error;

        setEmployees(employeeResult.data ?? []);
        setSelectedEmployee((current) => current || employeeResult.data?.[0]?.id || '');
        setLogs(logResult.data ?? []);
        setActiveClockInCount(activeLogResult.count ?? 0);
        await loadAttendanceSchedules((logResult.data ?? []) as AttendanceLog[]);
        setSchedules(((scheduleResult.data ?? []) as DutySchedule[]).filter((schedule) => !isPastSchedule(schedule)).slice(0, 20));
        setPastSchedules(((pastResult.data ?? []) as DutySchedule[]).filter(isPastSchedule));
      } catch (caughtError) {
        console.error('Load employer dashboard failed:', caughtError);
        setError(caughtError instanceof Error ? caughtError.message : 'Unable to load employer dashboard.');
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();

    const channel = supabase
      .channel('realtime-attendance')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_logs' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const newLog = payload.new as AttendanceLog;
          const attendanceRange = getDateRange(attendanceDate);
          if (newLog.clock_in && !newLog.clock_out) setActiveClockInCount((current) => current + 1);
          if (!isLogInDateRange(newLog, attendanceRange)) return;
          setLogs((prev) => [newLog, ...prev.filter((log) => log.id !== newLog.id)].slice(0, 50));
          void loadAttendanceSchedules([newLog]);
        }
        if (payload.eventType === 'UPDATE') {
          const updatedLog = payload.new as AttendanceLog;
          const oldLog = payload.old as Partial<AttendanceLog>;
          const attendanceRange = getDateRange(attendanceDate);
          if (!oldLog.clock_out && updatedLog.clock_out) {
            setActiveClockInCount((current) => Math.max(0, current - 1));
          }
          setLogs((prev) => {
            if (!isLogInDateRange(updatedLog, attendanceRange)) return prev.filter((log) => log.id !== updatedLog.id);
            if (prev.some((log) => log.id === updatedLog.id)) {
              return prev.map((log) => (log.id === updatedLog.id ? updatedLog : log));
            }
            return [updatedLog, ...prev].slice(0, 50);
          });
          void loadAttendanceSchedules([updatedLog]);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [attendanceDate, pastScheduleDate, supabase]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);

    if (!selectedEmployee || !scheduledDate || !startTime || !endTime) {
      setError('Select an employee, date, start time, and end time.');
      return;
    }

    if (endTime <= startTime) {
      setError('End time must be after start time.');
      return;
    }

    setSaving(true);

    try {
      const newSchedule = {
        employee_id: selectedEmployee,
        scheduled_date: scheduledDate,
        start_time: startTime,
        end_time: endTime,
        notes: notes.trim() || null,
      };

      if (isPastSchedule({ id: 'preview', ...newSchedule })) {
        setError('Schedule must be in the future or later today.');
        return;
      }

      const { data: overlappingSchedules, error: overlapError } = await supabase
        .from('duty_schedules')
        .select('id')
        .eq('employee_id', selectedEmployee)
        .eq('scheduled_date', scheduledDate)
        .lt('start_time', endTime)
        .gt('end_time', startTime)
        .limit(1);

      if (overlapError) throw overlapError;
      if ((overlappingSchedules ?? []).length > 0) {
        setError('This employee already has an overlapping schedule.');
        return;
      }

      const { error: insertError } = await supabase
        .from('duty_schedules')
        .insert([newSchedule]);

      if (insertError) throw insertError;

      const { data: refreshedSchedules, error: refreshError } = await supabase
        .from('duty_schedules')
        .select('*')
        .gte('scheduled_date', getToday())
        .order('scheduled_date', { ascending: true })
        .order('start_time', { ascending: true })
        .limit(20);

      if (refreshError) {
        const fallbackSchedule = { id: crypto.randomUUID(), ...newSchedule };
        if (isPastSchedule(fallbackSchedule)) {
          setPastSchedules((current) => (fallbackSchedule.scheduled_date === pastScheduleDate ? [fallbackSchedule, ...current] : current));
        } else {
          setSchedules((current) => [fallbackSchedule, ...current]);
        }
      } else {
        setSchedules(((refreshedSchedules ?? []) as DutySchedule[]).filter((schedule) => !isPastSchedule(schedule)));
        if (scheduledDate === pastScheduleDate) {
          setPastSchedules(((refreshedSchedules ?? []) as DutySchedule[]).filter((schedule) => schedule.scheduled_date === pastScheduleDate && isPastSchedule(schedule)));
        }
      }

      setMessage('Schedule assigned.');
      setNotes('');
    } catch (caughtError) {
      console.error('Create schedule failed:', caughtError);
      setError(getErrorMessage(caughtError, 'Unable to create schedule.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchedule = async (schedule: DutySchedule) => {
    const employeeName = employeeNames.get(schedule.employee_id) ?? 'this employee';
    const confirmed = window.confirm(`Delete the schedule for ${employeeName} on ${schedule.scheduled_date}?`);

    if (!confirmed) return;

    setError(null);
    setMessage(null);
    setDeletingScheduleId(schedule.id);

    try {
      const { error: deleteError } = await supabase
        .from('duty_schedules')
        .delete()
        .eq('id', schedule.id);

      if (deleteError) throw deleteError;

      setSchedules((current) => current.filter((currentSchedule) => currentSchedule.id !== schedule.id));
      setPastSchedules((current) => current.filter((currentSchedule) => currentSchedule.id !== schedule.id));
      setMessage('Schedule deleted.');
    } catch (caughtError) {
      console.error('Delete schedule failed:', caughtError);
      setError(getErrorMessage(caughtError, 'Unable to delete schedule.'));
    } finally {
      setDeletingScheduleId(null);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 border-b border-slate-800 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-medium uppercase text-sky-300">Employer workspace</p>
            <h1 className="mt-2 text-3xl font-semibold">Schedules and attendance</h1>
            <p className="mt-2 max-w-2xl text-slate-400">Assign employee shifts, then monitor clock-in and clock-out activity as it happens.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ExportCSV rows={csvRows} />
            <LogoutButton />
          </div>
        </header>

        {error ? <div className="rounded-lg border border-rose-600 bg-rose-950/70 p-4 text-sm text-rose-100">{error}</div> : null}
        {message ? <div className="rounded-lg border border-emerald-600 bg-emerald-950/60 p-4 text-sm text-emerald-100">{message}</div> : null}

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Employees</p>
            <p className="mt-2 text-3xl font-semibold">{employees.length}</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Clocked in now</p>
            <p className="mt-2 text-3xl font-semibold text-emerald-300">{activeClockInCount}</p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Completed on selected date</p>
            <p className="mt-2 text-3xl font-semibold">{completedForSelectedDate}</p>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[420px_1fr]">
          <form className="rounded-lg border border-slate-800 bg-slate-900 p-6" onSubmit={handleSubmit}>
            <h2 className="text-xl font-semibold">Assign schedule</h2>
            <div className="mt-6 space-y-5">
              <label className="block">
                <span className="text-sm text-slate-300">Employee</span>
                <select
                  value={selectedEmployee}
                  onChange={(event) => setSelectedEmployee(event.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none focus:border-sky-400"
                >
                  {employees.length === 0 ? <option value="">No employees found</option> : null}
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.full_name ?? 'Unnamed employee'}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-sm text-slate-300">Date</span>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(event) => setScheduledDate(event.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none focus:border-sky-400"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-sm text-slate-300">Start</span>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(event) => setStartTime(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none focus:border-sky-400"
                  />
                </label>
                <label className="block">
                  <span className="text-sm text-slate-300">End</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(event) => setEndTime(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none focus:border-sky-400"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-sm text-slate-300">Notes</span>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={4}
                  className="mt-2 w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none focus:border-sky-400"
                />
              </label>

              <button
                type="submit"
                disabled={saving || employees.length === 0}
                className="w-full rounded-lg bg-sky-500 px-4 py-3 font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
              >
                {saving ? 'Assigning...' : 'Assign schedule'}
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-slate-800 bg-slate-900 p-6">
            <div className="flex flex-col gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex rounded-lg bg-slate-950 p-1">
                <button
                  type="button"
                  onClick={() => setScheduleTab('upcoming')}
                  className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                    scheduleTab === 'upcoming' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-slate-100'
                  }`}
                >
                  Upcoming schedules
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleTab('past')}
                  className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                    scheduleTab === 'past' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-slate-100'
                  }`}
                >
                  Past schedules
                </button>
              </div>

              {scheduleTab === 'past' ? (
                <input
                  type="date"
                  value={pastScheduleDate}
                  onChange={(event) => setPastScheduleDate(event.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
                />
              ) : null}
            </div>

            {scheduleTab === 'upcoming' ? (
              loading ? (
                <p className="mt-4 text-slate-400">Loading schedules...</p>
              ) : schedules.length === 0 ? (
                <p className="mt-4 text-slate-400">No upcoming schedules yet.</p>
              ) : (
                <div className="mt-5 overflow-auto">
                  <table className="min-w-full text-sm">
                    <thead className="text-left text-slate-400">
                      <tr className="border-b border-slate-800">
                        <th className="py-3 pr-4 font-medium">Employee</th>
                        <th className="py-3 pr-4 font-medium">Date</th>
                        <th className="py-3 pr-4 font-medium">Time</th>
                        <th className="py-3 pr-4 font-medium">Notes</th>
                        <th className="py-3 pr-4 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {schedules.map((schedule) => (
                        <tr key={schedule.id} className="border-b border-slate-800">
                          <td className="py-3 pr-4">{employeeNames.get(schedule.employee_id) ?? schedule.employee_id.slice(0, 8)}</td>
                          <td className="py-3 pr-4">{schedule.scheduled_date}</td>
                          <td className="py-3 pr-4">{formatTime(schedule.start_time)} - {formatTime(schedule.end_time)}</td>
                          <td className="py-3 pr-4 text-slate-300">{schedule.notes ?? '-'}</td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              onClick={() => handleDeleteSchedule(schedule)}
                              disabled={deletingScheduleId === schedule.id}
                              className="rounded border border-rose-500 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-950 disabled:opacity-50"
                            >
                              {deletingScheduleId === schedule.id ? 'Deleting...' : 'Delete'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : loading ? (
              <p className="mt-4 text-slate-400">Loading past schedules...</p>
            ) : pastSchedules.length === 0 ? (
              <p className="mt-4 text-slate-400">No ended schedules for this date.</p>
            ) : (
              <div className="mt-5 overflow-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-3 pr-4 font-medium">Employee</th>
                      <th className="py-3 pr-4 font-medium">Date</th>
                      <th className="py-3 pr-4 font-medium">Time</th>
                      <th className="py-3 pr-4 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pastSchedules.map((schedule) => (
                      <tr key={schedule.id} className="border-b border-slate-800">
                        <td className="py-3 pr-4">{employeeNames.get(schedule.employee_id) ?? schedule.employee_id.slice(0, 8)}</td>
                        <td className="py-3 pr-4">{schedule.scheduled_date}</td>
                        <td className="py-3 pr-4">{formatTime(schedule.start_time)} - {formatTime(schedule.end_time)}</td>
                        <td className="py-3 pr-4 text-slate-300">{schedule.notes ?? '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-slate-800 bg-slate-900 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold">Employee clock-in / clock-out</h2>
              <p className="mt-1 text-sm text-slate-400">Showing records for {formatDate(attendanceDate)}</p>
            </div>
            <input
              type="date"
              value={attendanceDate}
              onChange={(event) => setAttendanceDate(event.target.value)}
              className="w-fit rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
            />
          </div>
          {loading ? (
            <p className="mt-4 text-slate-400">Loading attendance...</p>
          ) : logs.length === 0 ? (
            <p className="mt-4 text-slate-400">No attendance records found for this date.</p>
          ) : (
            <div className="mt-5 overflow-auto">
              <table className="min-w-full text-sm">
                <thead className="text-left text-slate-400">
                  <tr className="border-b border-slate-800">
                    <th className="py-3 pr-4 font-medium">Employee</th>
                    <th className="py-3 pr-4 font-medium">Clock in</th>
                    <th className="py-3 pr-4 font-medium">Clock out</th>
                    <th className="py-3 pr-4 font-medium">Status</th>
                    <th className="py-3 pr-4 font-medium">Out status</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b border-slate-800">
                      <td className="py-3 pr-4">{employeeNames.get(log.employee_id) ?? log.employee_id.slice(0, 8)}</td>
                      <td className="py-3 pr-4">{formatDateTime(log.clock_in)}</td>
                      <td className="py-3 pr-4">{formatDateTime(log.clock_out)}</td>
                      <td className="py-3 pr-4">
                        <span className="rounded bg-slate-800 px-2 py-1 text-xs uppercase text-slate-200">{log.status ?? 'pending'}</span>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded bg-slate-800 px-2 py-1 text-xs uppercase text-slate-200">
                          {getClockOutStatus(log, log.duty_schedule_id ? attendanceSchedules[log.duty_schedule_id] : undefined)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
