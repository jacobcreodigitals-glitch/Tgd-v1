import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options?: Record<string, unknown>) {
          try {
            cookieStore.set(name, value, options as Parameters<typeof cookieStore.set>[2]);
          } catch {
            // Server Components may not allow cookie mutation here; middleware will handle session refresh.
          }
        },
        remove(name: string, options?: Record<string, unknown>) {
          try {
            cookieStore.set(name, '', {
              ...(options as Parameters<typeof cookieStore.set>[2]),
              maxAge: 0,
            });
          } catch {
            // Server Components may not allow cookie mutation here; middleware will handle session refresh.
          }
        },
      },
    }
  );
}
