import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options?: Record<string, unknown>) {
          request.cookies.set({ name, value, ...(options ?? {}) });
          response = NextResponse.next({ request });
          response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2]);
        },
        remove(name: string, options?: Record<string, unknown>) {
          request.cookies.set({ name, value: '', ...(options ?? {}) });
          response = NextResponse.next({ request });
          response.cookies.set(name, '', {
            ...(options as Parameters<typeof response.cookies.set>[2]),
            maxAge: 0,
          });
        },
      },
    }
  );

  const { data: { user } = {} } = await supabase.auth.getUser();
  const pathname = request.nextUrl.pathname;

  if (!user && pathname.startsWith('/dashboard')) {
    return NextResponse.redirect(new URL('/auth/login', request.url));
  }

  let role: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    role = profile?.role ?? null;
  }

  if (user && (pathname === '/auth/login' || pathname === '/auth/register')) {
    return NextResponse.redirect(new URL(role === 'employer' ? '/dashboard/employer' : '/dashboard/employee', request.url));
  }

  if (user && role === 'employer' && pathname.startsWith('/dashboard/employee')) {
    return NextResponse.redirect(new URL('/dashboard/employer', request.url));
  }

  if (user && role === 'employee' && pathname.startsWith('/dashboard/employer')) {
    return NextResponse.redirect(new URL('/dashboard/employee', request.url));
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
