'use client';

import type { AdminMatchRow } from '@seep/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { DataTable, Pager, type Column } from '@/components/admin/data-table';
import { Badge, errorText, fmtDate, PageTitle } from '@/components/admin/ui';
import { Input } from '@/components/ui/input';
import { adminApi } from '@/lib/admin-api';

const LIMIT = 50;
const field = 'h-9 rounded-md border border-gold/30 bg-black/40 px-2 text-xs';

export default function AdminMatchesPage() {
  const router = useRouter();
  const [filters, setFilters] = useState({
    userId: '',
    roomCode: '',
    status: '',
    from: '',
    to: '',
  });
  const [applied, setApplied] = useState(filters);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ items: AdminMatchRow[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    adminApi
      .matches({
        ...applied,
        from: applied.from ? new Date(applied.from).toISOString() : '',
        to: applied.to ? new Date(`${applied.to}T23:59:59`).toISOString() : '',
        limit: LIMIT,
        offset,
      })
      .then((d) => {
        if (live) setData(d);
      })
      .catch((err: unknown) => {
        if (live) setError(errorText(err));
      });
    return () => {
      live = false;
    };
  }, [applied, offset]);

  const columns = useMemo<Column<AdminMatchRow>[]>(
    () => [
      { id: 'when', header: 'Started', cell: (m) => fmtDate(m.startedAt) },
      {
        id: 'room',
        header: 'Room',
        cell: (m) => <span className="font-mono text-gold-light">{m.roomCode}</span>,
      },
      { id: 'mode', header: 'Mode', cell: (m) => m.mode },
      {
        id: 'status',
        header: 'Status',
        cell: (m) => (
          <Badge
            tone={m.status === 'FINISHED' ? 'good' : m.status === 'ABANDONED' ? 'bad' : 'warn'}
          >
            {m.status}
          </Badge>
        ),
      },
      {
        id: 'players',
        header: 'Players',
        cell: (m) =>
          m.players
            .map(
              (p) =>
                `${p.username}${p.isBot && !/bot\)$/.test(p.username) ? ' (bot)' : ''}${p.won ? ' ★' : ''}`,
            )
            .join(', '),
      },
      { id: 'deals', header: 'Deals', className: 'text-right', cell: (m) => m.deals },
    ],
    [],
  );

  return (
    <div className="space-y-3">
      <PageTitle title="Matches" />
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setOffset(0);
          setApplied(filters);
        }}
      >
        <Input
          className="h-9 w-56"
          placeholder="User id"
          aria-label="User id"
          value={filters.userId}
          onChange={(e) => setFilters({ ...filters, userId: e.target.value.trim() })}
        />
        <Input
          className="h-9 w-28 font-mono uppercase"
          placeholder="Room"
          aria-label="Room code"
          maxLength={6}
          value={filters.roomCode}
          onChange={(e) => setFilters({ ...filters, roomCode: e.target.value.toUpperCase() })}
        />
        <select
          className={field}
          aria-label="Status"
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
        >
          <option value="">Any status</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="FINISHED">Finished</option>
          <option value="ABANDONED">Abandoned</option>
        </select>
        <input
          type="date"
          className={field}
          aria-label="From date"
          value={filters.from}
          onChange={(e) => setFilters({ ...filters, from: e.target.value })}
        />
        <input
          type="date"
          className={field}
          aria-label="To date"
          value={filters.to}
          onChange={(e) => setFilters({ ...filters, to: e.target.value })}
        />
        <button
          type="submit"
          className="h-9 rounded-md bg-gold px-3 text-xs font-semibold text-black"
        >
          Search
        </button>
      </form>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <DataTable
        data={data?.items ?? []}
        columns={columns}
        rowId={(m) => m.id}
        onRowClick={(m) => router.push(`/admin/matches/${m.id}`)}
        loading={data === null}
        empty="No matches found."
      />
      {data && <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />}
    </div>
  );
}
