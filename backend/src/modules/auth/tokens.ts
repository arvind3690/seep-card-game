import { createHmac } from 'node:crypto';
import type { UserRole } from '@seep/shared';
import { SignJWT, jwtVerify } from 'jose';
import type { Env } from '../../env';

export interface AccessClaims {
  userId: string;
  role: UserRole;
  isGuest: boolean;
}

export const ACCESS_COOKIE = 'seep_at';
export const REFRESH_COOKIE = 'seep_rt';

/** Signs and verifies short-lived access JWTs (HS256) and hashes opaque refresh tokens. */
export class TokenService {
  private readonly accessKey: Uint8Array;

  constructor(private readonly env: Env) {
    this.accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
  }

  async signAccess(claims: AccessClaims): Promise<string> {
    return new SignJWT({ role: claims.role, guest: claims.isGuest })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.userId)
      .setIssuedAt()
      .setIssuer('seep')
      .setExpirationTime(`${this.env.ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.accessKey);
  }

  /** Returns the claims, or null if the token is missing, invalid or expired. */
  async verifyAccess(token: string | undefined): Promise<AccessClaims | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        issuer: 'seep',
        algorithms: ['HS256'],
      });
      if (typeof payload.sub !== 'string') return null;
      return {
        userId: payload.sub,
        role: payload.role === 'ADMIN' ? 'ADMIN' : 'USER',
        isGuest: payload.guest === true,
      };
    } catch {
      return null;
    }
  }

  /** Keyed hash of an opaque refresh token; only the hash is stored in the database. */
  hashRefresh(token: string): string {
    return createHmac('sha256', this.env.JWT_REFRESH_SECRET).update(token).digest('hex');
  }

  get refreshTtlMs(): number {
    return this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  }

  get cookieSecure(): boolean {
    return this.env.COOKIE_SECURE ?? this.env.NODE_ENV === 'production';
  }
}

/** Reads one cookie from a raw Cookie header (used for the Socket.IO handshake). */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
