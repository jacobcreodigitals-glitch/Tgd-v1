import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-16 text-slate-100">
      <div className="mx-auto flex w-full max-w-md flex-col gap-8 text-center">
        <div className="space-y-3">
          <h1 className="text-4xl font-semibold sm:text-5xl">Employee Duty & Attendance</h1>
          <p className="text-lg font-medium text-sky-300">TGD - SYSv1</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Link className="rounded-lg bg-sky-500 px-6 py-4 text-center text-base font-semibold text-slate-950 transition hover:bg-sky-400" href="/auth/login">
            Sign In
          </Link>
          <Link className="rounded-lg border border-slate-600 px-6 py-4 text-center text-base font-semibold text-slate-100 transition hover:border-slate-400" href="/auth/register">
            Create Account
          </Link>
        </div>
      </div>
    </main>
  );
}
