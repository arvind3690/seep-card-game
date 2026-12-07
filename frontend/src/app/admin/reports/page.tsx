'use client';

import type { AdminReport } from '@seep/shared';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DataTable, Pager, type Column } from '@/components/admin/data-table';
import { Badge, errorText, fmtDate, PageTitle } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { adminApi } from '@/lib/admin-api';

const LIMIT = 50;
const REASON_LABEL: Record<string, string> = {
  CHAT_ABUSE: 'Chat abuse',
  CHEATING: 'Cheating',
  NAME: 'Offensive name',
  OTHER: 'Other',
};

export default function AdminReportsPage() {
  const [status, setStatus] = useState('OPEN');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ items: AdminReport[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<AdminReport | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(() => {
    adminApi
      .reports({ status: status || undefined, limit: LIMIT, offset })
      .then(setData)
      .catch((err: unknown) => setError(errorText(err)));
  }, [status, offset]);
  useEffect(load, [load]);

  const columns = useMemo<Column<AdminReport>[]>(
    () => [
      { id: 'when', header: 'Filed', cell: (r) => fmtDate(r.createdAt) },
      {
        id: 'target',
        header: 'Reported',
        cell: (r) => (
          <Link
            href={`/admin/users/${r.target.id}`}
            className="text-gold underline"
            onClick={(e) => e.stopPropagation()}
          >
            {r.target.username}
          </Link>
        ),
      },
      { id: 'reason', header: 'Reason', cell: (r) => REASON_LABEL[r.reason] ?? r.reason },
      {
        id: 'details',
        header: 'Details',
        cell: (r) => <span className="line-clamp-2 max-w-72">{r.details || '—'}</span>,
      },
      {
        id: 'room',
        header: 'Room',
        cell: (r) => <span className="font-mono">{r.roomCode ?? '—'}</span>,
      },
      { id: 'by', header: 'Reporter', cell: (r) => r.reporter.username },
      {
        id: 'status',
        header: 'Status',
        cell: (r) => (
          <Badge tone={r.status === 'OPEN' ? 'warn' : r.status === 'RESOLVED' ? 'good' : 'neutral'}>
            {r.status}
          </Badge>
        ),
      },
    ],
    [],
  );

  async function resolve(next: 'RESOLVED' | 'DISMISSED'): Promise<void> {
    if (!open) return;
    try {
      await adminApi.resolveReport(open.id, next, note);
      setOpen(null);
      setNote('');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div className="space-y-3">
      <PageTitle title="Reports">
        <select
          className="h-9 rounded-md border border-gold/30 bg-black/40 px-2 text-xs"
          value={status}
          aria-label="Status"
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="OPEN">Open</option>
          <option value="RESOLVED">Resolved</option>
          <option value="DISMISSED">Dismissed</option>
          <option value="">All</option>
        </select>
      </PageTitle>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <DataTable
        data={data?.items ?? []}
        columns={columns}
        rowId={(r) => r.id}
        onRowClick={setOpen}
        loading={data === null}
        empty="No reports."
      />
      {data && <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />}
      <Modal open={open !== null} onClose={() => setOpen(null)} title="Report">
        {open && (
          <div className="space-y-3 text-sm">
            <p>
              <strong>{open.reporter.username}</strong> reported{' '}
              <strong>{open.target.username}</strong> for {REASON_LABEL[open.reason] ?? open.reason}
              {open.roomCode ? ` in room ${open.roomCode}` : ''}.
            </p>
            <p className="rounded bg-white/5 p-2 text-foreground/80">
              {open.details || 'No details given.'}
            </p>
            {open.target.bannedUntil && (
              <Badge tone="bad">Already banned until {fmtDate(open.target.bannedUntil)}</Badge>
            )}
            {open.status === 'OPEN' ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor="note">Resolution note</Label>
                  <textarea
                    id="note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={500}
                    className="h-20 w-full rounded-md border border-gold/30 bg-black/40 p-2 text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/admin/users/${open.target.id}`} className="flex-1">
                    <Button variant="ghost" className="w-full">
                      Open user
                    </Button>
                  </Link>
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => void resolve('DISMISSED')}
                  >
                    Dismiss
                  </Button>
                  <Button className="flex-1" onClick={() => void resolve('RESOLVED')}>
                    Mark resolved
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-foreground/70">
                {open.status.toLowerCase()} by {open.resolvedBy ?? '—'} on{' '}
                {fmtDate(open.resolvedAt)}
                {open.resolution ? `: ${open.resolution}` : ''}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
