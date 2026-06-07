'use client';

import { useState } from 'react';
import { createClient } from '@/utils/supabase/client';

export default function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'employee' | 'employer'>('employee');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            full_name: fullName,
            role,
          },
        },
      });

      if (error) {
        setError(error.message);
        return;
      }

      setMessage('Check your email for confirmation instructions.');
    } catch (caughtError) {
      console.error('Register handler caught:', caughtError);
      setError('Unexpected registration error. Check browser console.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-16 text-slate-100">
      <div className="mx-auto max-w-lg rounded-lg border border-slate-700 bg-slate-900/95 p-8 shadow-xl shadow-slate-950/30">
        <h1 className="text-3xl font-semibold">Create an account</h1>
        <p className="mt-2 text-sm text-slate-400">Choose employer or employee so the app can open the right workspace.</p>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <label htmlFor="full-name" className="block">
            <span className="text-sm text-slate-300">Full name</span>
            <input
              id="full-name"
              name="fullName"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none transition focus:border-sky-400"
            />
          </label>

          <label htmlFor="email" className="block">
            <span className="text-sm text-slate-300">Email</span>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none transition focus:border-sky-400"
            />
          </label>

          <label htmlFor="password" className="block">
            <span className="text-sm text-slate-300">Password</span>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none transition focus:border-sky-400"
            />
          </label>

          <label className="block">
            <span className="text-sm text-slate-300">Role</span>
            <select
              value={role}
              onChange={(event) => setRole(event.target.value as 'employee' | 'employer')}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none transition focus:border-sky-400"
            >
              <option value="employee">Employee</option>
              <option value="employer">Employer</option>
            </select>
          </label>

          {error ? <p className="text-sm text-rose-400">{error}</p> : null}
          {message ? <p className="text-sm text-slate-200">{message}</p> : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-sky-500 px-4 py-3 text-base font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? 'Registering...' : 'Register'}
          </button>
        </form>
      </div>
    </main>
  );
}
