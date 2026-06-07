'use client';

interface AttendanceRow {
  id: string;
  employee: string;
  clockIn: string;
  clockOut: string;
  status: string;
  outStatus: string;
}

interface Props {
  rows: AttendanceRow[];
}

export default function ExportCSV({ rows }: Props) {
  const handleExport = () => {
    const headers = ['ID', 'Employee', 'Clock in', 'Clock out', 'Status', 'Out status'];
    const csv = [
      headers.join(','),
      ...rows.map((row) =>
        [row.id, row.employee, row.clockIn, row.clockOut, row.status, row.outStatus].map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')
      ),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `attendance-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button
      type="button"
      onClick={handleExport}
      className="rounded-2xl bg-slate-700 px-4 py-3 text-sm font-semibold text-slate-100 transition hover:bg-slate-600"
    >
      Export CSV
    </button>
  );
}
