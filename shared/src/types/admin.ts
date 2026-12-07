/** Admin panel response shapes (docs/API.md, "Admin"). */
import type { RuleConfig, TableMode } from '../engine/config';
import type {
  MatchStatus,
  PublicUser,
  RoomStatus,
  RoomVisibility,
  UserRole,
  UserStats,
} from './index';

export interface AdminDashboard {
  onlineUsers: number;
  activeRooms: number;
  playingRooms: number;
  gamesToday: number;
  games7d: number;
  games30d: number;
  /** Matches started per UTC day, oldest first (30 entries). */
  gamesPerDay: { day: string; games: number; finished: number }[];
  avgMatchMinutes: number | null;
  avgDealsPerMatch: number | null;
  /** Seeps per scored deal (last 30 days). */
  seepsPerDeal: number | null;
  /** Share of seats played by bots in matches of the last 30 days (0..1). */
  botSeatShare: number | null;
  modeSplit: { mode: TableMode; games: number }[];
  totalUsers: number;
  openReports: number;
}

export interface AdminRoomRow {
  code: string;
  mode: TableMode;
  status: RoomStatus;
  visibility: RoomVisibility;
  hostName: string;
  players: {
    seat: number;
    name: string | null;
    kind: 'EMPTY' | 'HUMAN' | 'BOT';
    connected: boolean;
  }[];
  spectators: number;
  matchId: string | null;
  createdAt: string;
}

export interface AdminUserRow extends PublicUser {
  email: string | null;
  role: UserRole;
  chips: number;
  stats: UserStats;
  bannedUntil: string | null;
  createdAt: string;
}

export interface ChipLedgerEntry {
  id: string;
  amount: number;
  balanceAfter: number;
  reason: string;
  note: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface AdminUserDetail extends AdminUserRow {
  banReason: string | null;
  ledger: ChipLedgerEntry[];
  matches: AdminMatchRow[];
  reportsAgainst: number;
}

export interface AdminMatchRow {
  id: string;
  roomCode: string;
  mode: TableMode;
  status: MatchStatus;
  players: {
    seat: number;
    username: string;
    isBot: boolean;
    won: boolean | null;
    userId: string | null;
  }[];
  deals: number;
  startedAt: string;
  endedAt: string | null;
}

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export interface AdminReport {
  id: string;
  reporter: { id: string; username: string };
  target: { id: string; username: string; bannedUntil: string | null };
  roomCode: string | null;
  reason: string;
  details: string;
  status: ReportStatus;
  resolution: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AdminSettings {
  turnTimerSeconds: number;
  reconnectGraceSeconds: number;
  dailyChipAmount: number;
  maintenanceMode: boolean;
  /** Mask profanity in chat. */
  profanityFilter: boolean;
  /** Overrides applied on top of the engine defaults when a room is created. */
  defaultRules: Record<TableMode, Partial<RuleConfig>>;
}

export interface Announcement {
  id: string;
  message: string;
  active: boolean;
  startsAt: string;
  endsAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  admin: { id: string; username: string };
  action: string;
  targetType: string;
  targetId: string | null;
  details: unknown;
  createdAt: string;
}

/** GET /status — public banner data for the lobby. */
export interface PublicStatus {
  maintenanceMode: boolean;
  announcements: { id: string; message: string }[];
}

export interface Paged<T> {
  items: T[];
  total: number;
}
