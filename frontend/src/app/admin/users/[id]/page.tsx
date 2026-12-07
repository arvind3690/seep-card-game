'use client';

import type { AdminMatchRow, AdminUserDetail, ChipLedgerEntry } from '@seep/shared';
import { Ban, Coins, RotateCcw, ShieldCheck, ShieldOff, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DataTable, type Column } from '@/components/admin/data-table';
import {
  Badge,
  errorText,
  fmtDate,
  PageTitle,
  ReasonDialog,
  StatCard,
} from '@/components/admin/ui';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { adminApi } from '@/lib/admin-api';
import { useSession } from '@/stores/session-store';

type Dialog = 'chips' | 'ban' | 'unban' | 'reset' | 'role' | null;

export default function AdminUserPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const me = useSession((s) => s.me);
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [amount, setAmount] = useState(100);
  const [hours, setHours] = useState('24');
  const [resetWhat, setResetWhat] = useState({ username: true, avatar: true });

  const load = useCallback(() => {
    adminApi
      .user(id)
      .then(setUser)
      .catch((err: unknown) => setError(errorText(err)));
  }, [id]);
  useEffect(load, [load]);

  const ledgerColumns = useMemo<Column<ChipLedgerEntry>[]>(
    () => [
      { id: 'when', header: 'When', cell: (t) => fmtDate(t.createdAt) },
      { id: 'reason', header: 'Type', cell: (t) => t.reason },
      {
        id: 'amount',
        header: 'Amount',
        className: 'text-right',
        cell: (t) => (
          <span className={t.amount < 0 ? 'text-red-300' : 'text-emerald-300'}>
            {t.amount > 0 ? `+${t.amount}` : t.amount}
          </span>
        ),
      },
      { id: 'balance', header: 'Balance', className: 'text-right', cell: (t) => t.balanceAfter },
      { id: 'note', header: 'Note', cell: (t) => t.note ?? '' },
      { id: 'by', header: 'By', cell: (t) => t.actorName ?? '' },
    ],
    [],
  );

  const matchColumns = useMemo<Column<AdminMatchRow>[]>(
    () => [
      { id: 'when', header: 'Started', cell: (m) => fmtDate(m.startedAt) },
      { id: 'room', header: 'Room', cell: (m) => <span className="font-mono">{m.roomCode}</span> },
      { id: 'mode', header: 'Mode', cell: (m) => m.mode },
      { id: 'status', header: 'Status', cell: (m) => m.status },
      {
        id: 'result',
        header: 'Result',
        cell: (m) => {
          const seat = m.players.find((p) => p.userId === id);
          if (seat?.won === true) return <Badge tone="good">won</Badge>;
          if (seat?.won === false) return <Badge tone="bad">lost</Badge>;
          return '—';
        },
      },
      { id: 'deals', header: 'Deals', className: 'text-right', cell: (m) => m.deals },
    ],
    [id],
  );

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!user) return <p className="text-sm text-foreground/60">Loading…</p>;
  const self = me?.id === user.id;

  return (
    <div className="space-y-5">
      <PageTitle title={user.username}>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setDialog('chips')}
          data-testid="adjust-chips"
        >
          <Coins className="size-4" /> Adjust chips
        </Button>
        {user.bannedUntil ? (
          <Button size="sm" variant="outline" onClick={() => setDialog('unban')}>
            <Undo2 className="size-4" /> Unban
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="text-red-300"
            onClick={() => setDialog('ban')}
            disabled={self}
          >
            <Ban className="size-4" /> Ban
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setDialog('reset')}>
          <RotateCcw className="size-4" /> Reset name/avatar
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setDialog('role')}
          disabled={self || (user.isGuest && user.role !== 'ADMIN')}
        >
          {user.role === 'ADMIN' ? (
            <ShieldOff className="size-4" />
          ) : (
            <ShieldCheck className="size-4" />
          )}
          {user.role === 'ADMIN' ? 'Remove admin' : 'Make admin'}
        </Button>
      </PageTitle>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Avatar avatar={user.avatar} size={44} />
        <div className="space-y-1">
          <p>
            {user.email ?? 'Guest account'} ·{' '}
            <span className="font-mono text-xs text-foreground/50">{user.id}</span>
          </p>
          <p className="flex flex-wrap gap-1">
            {user.role === 'ADMIN' && <Badge tone="gold">ADMIN</Badge>}
            {user.isGuest && <Badge>guest</Badge>}
            {user.bannedUntil && (
              <Badge tone="bad">
                banned until {fmtDate(user.bannedUntil)}
                {user.banReason ? ` (${user.banReason})` : ''}
              </Badge>
            )}
            {user.reportsAgainst > 0 && <Badge tone="warn">{user.reportsAgainst} reports</Badge>}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Chips" value={user.chips.toLocaleString()} />
        <StatCard label="Games" value={user.stats.gamesPlayed} />
        <StatCard label="Wins" value={user.stats.gamesWon} />
        <StatCard label="Seeps" value={user.stats.seeps} />
        <StatCard label="Joined" value={new Date(user.createdAt).toLocaleDateString()} />
      </div>

      <section className="space-y-2">
        <h2 className="text-sm text-foreground/70">Match history</h2>
        <DataTable
          data={user.matches}
          columns={matchColumns}
          rowId={(m) => m.id}
          onRowClick={(m) => router.push(`/admin/matches/${m.id}`)}
          empty="No matches."
        />
      </section>
      <section className="space-y-2">
        <h2 className="text-sm text-foreground/70">Chip ledger (virtual chips)</h2>
        <DataTable
          data={user.ledger}
          columns={ledgerColumns}
          rowId={(t) => t.id}
          empty="No chip movements."
        />
      </section>
      <Link href="/admin/users" className="text-sm text-gold underline">
        All users
      </Link>

      <ReasonDialog
        open={dialog === 'chips'}
        title="Adjust virtual chips"
        description="Positive adds, negative removes. Balances never go below zero."
        confirmLabel="Apply"
        onClose={() => setDialog(null)}
        onConfirm={async (reason) => {
          await adminApi.adjustChips(user.id, amount, reason);
          load();
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="amount">Amount</Label>
          <Input
            id="amount"
            type="number"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
          />
        </div>
      </ReasonDialog>
      <ReasonDialog
        open={dialog === 'ban'}
        title={`Ban ${user.username}`}
        description="Signs them out everywhere and disconnects them from live games."
        confirmLabel="Ban"
        onClose={() => setDialog(null)}
        onConfirm={async (reason) => {
          await adminApi.ban(user.id, hours === 'perm' ? null : Number(hours), reason);
          load();
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="hours">Duration</Label>
          <select
            id="hours"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className="h-10 w-full rounded-md border border-gold/30 bg-black/40 px-2 text-sm"
          >
            <option value="1">1 hour</option>
            <option value="24">1 day</option>
            <option value="168">7 days</option>
            <option value="720">30 days</option>
            <option value="perm">Permanent</option>
          </select>
        </div>
      </ReasonDialog>
      <ReasonDialog
        open={dialog === 'unban'}
        title={`Unban ${user.username}`}
        confirmLabel="Unban"
        onClose={() => setDialog(null)}
        onConfirm={async (reason) => {
          await adminApi.unban(user.id, reason);
          load();
        }}
      />
      <ReasonDialog
        open={dialog === 'reset'}
        title="Reset profile"
        confirmLabel="Reset"
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          await adminApi.reset(user.id, resetWhat);
          load();
        }}
      >
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={resetWhat.username}
            onChange={(e) => setResetWhat({ ...resetWhat, username: e.target.checked })}
          />
          Replace the display name
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={resetWhat.avatar}
            onChange={(e) => setResetWhat({ ...resetWhat, avatar: e.target.checked })}
          />
          Reset the avatar
        </label>
      </ReasonDialog>
      <ReasonDialog
        open={dialog === 'role'}
        title={user.role === 'ADMIN' ? 'Remove admin rights' : 'Make admin'}
        description={
          user.role === 'ADMIN' ? undefined : 'Admins can see and change everything in this panel.'
        }
        confirmLabel="Confirm"
        onClose={() => setDialog(null)}
        onConfirm={async (reason) => {
          await adminApi.setRole(user.id, user.role === 'ADMIN' ? 'USER' : 'ADMIN', reason);
          load();
        }}
      />
    </div>
  );
}
