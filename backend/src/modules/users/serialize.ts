import type { MeResponse, PublicUser, UserStats } from '@seep/shared';
import type { User } from '../../generated/prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Daily chips reset at 00:00 UTC. */
export function nextDailyClaimAt(lastClaim: Date | null, now = new Date()): Date {
  if (!lastClaim) return now;
  const start = Date.UTC(
    lastClaim.getUTCFullYear(),
    lastClaim.getUTCMonth(),
    lastClaim.getUTCDate(),
  );
  return new Date(start + DAY_MS);
}

export function statsOf(user: User): UserStats {
  return {
    gamesPlayed: user.gamesPlayed,
    gamesWon: user.gamesWon,
    seeps: user.seeps,
    bestDeal: user.bestDeal,
  };
}

export function toMe(user: User, now = new Date()): MeResponse {
  const next = nextDailyClaimAt(user.lastDailyClaimAt, now);
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    isGuest: user.isGuest,
    role: user.role,
    avatar: user.avatar,
    chips: user.chips,
    stats: statsOf(user),
    canClaimDaily: next.getTime() <= now.getTime(),
    nextDailyClaimAt: next.toISOString(),
    createdAt: user.createdAt.toISOString(),
  };
}

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, username: user.username, avatar: user.avatar, isGuest: user.isGuest };
}

export function isBanned(user: Pick<User, 'bannedUntil'>, now = new Date()): boolean {
  return user.bannedUntil !== null && user.bannedUntil.getTime() > now.getTime();
}
