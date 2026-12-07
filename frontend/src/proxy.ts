import { decodeJwt, jwtVerify, type JWTPayload } from 'jose';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Gate for /admin: only users whose access token says role = ADMIN get the admin pages. This is a UX gate — the
 * backend re-checks role = ADMIN (in the database) on every admin API call, so a forged or stale token gains nothing.
 * When JWT_ACCESS_SECRET is set (same as the backend) the signature is verified; expiry is tolerated for a week
 * because the short-lived access token is refreshed by the client.
 */
async function claimsOf(token: string): Promise<JWTPayload | null> {
  try {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) return decodeJwt(token);
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      issuer: 'seep',
      algorithms: ['HS256'],
      clockTolerance: '7d',
    });
    return payload;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const token = request.cookies.get('seep_at')?.value;
  const login = new URL(
    `/auth?mode=login&next=${encodeURIComponent(request.nextUrl.pathname)}`,
    request.url,
  );
  if (!token) return NextResponse.redirect(login);
  const claims = await claimsOf(token);
  if (!claims) return NextResponse.redirect(login);
  if (claims.role !== 'ADMIN') return NextResponse.redirect(new URL('/?denied=admin', request.url));
  return NextResponse.next();
}

export const config = { matcher: ['/admin', '/admin/:path*'] };
