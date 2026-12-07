'use client';

import type { AdminRoomRow } from '@seep/shared';
import { Eye, RefreshCw, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DataTable, type Column } from '@/components/admin/data-table';
import { Badge, errorText, fmtDate, PageTitle } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { adminApi } from '@/lib/admin-api';

export default function AdminRoomsPage() {
  const [rooms, setRooms] = useState<AdminRoomRow[] | null>(null);
  const [closing, setClosing] = useState<AdminRoomRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => {
    adminApi
      .rooms()
      .then((r) => setRooms(r.items))
      .catch((err: unknown) => setError(errorText(err)));
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  const columns = useMemo<Column<AdminRoomRow>[]>(
    () => [
      {
        id: 'code',
        header: 'Code',
        cell: (r) => <span className="font-mono text-gold-light">{r.code}</span>,
      },
      { id: 'mode', header: 'Mode', cell: (r) => r.mode },
      {
        id: 'status',
        header: 'Status',
        cell: (r) => (
          <Badge
            tone={r.status === 'PLAYING' ? 'good' : r.status === 'FINISHED' ? 'gold' : 'neutral'}
          >
            {r.status}
          </Badge>
        ),
      },
      { id: 'vis', header: 'Visibility', cell: (r) => r.visibility.toLowerCase() },
      { id: 'host', header: 'Host', cell: (r) => r.hostName },
      {
        id: 'players',
        header: 'Players',
        cell: (r) => (
          <span className="flex flex-wrap gap-1">
            {r.players.map((p) => (
              <Badge
                key={p.seat}
                tone={
                  p.kind === 'EMPTY'
                    ? 'neutral'
                    : p.kind === 'BOT'
                      ? 'warn'
                      : p.connected
                        ? 'good'
                        : 'bad'
                }
              >
                {p.kind === 'EMPTY' ? `#${p.seat + 1} empty` : p.name}
              </Badge>
            ))}
          </span>
        ),
      },
      { id: 'spec', header: 'Watching', cell: (r) => r.spectators },
      { id: 'created', header: 'Created', cell: (r) => fmtDate(r.createdAt) },
      {
        id: 'actions',
        header: '',
        className: 'text-right',
        cell: (r) => (
          <span className="flex justify-end gap-1">
            <Link href={`/admin/rooms/${r.code}`}>
              <Button size="sm" variant="ghost">
                <Eye className="size-4" /> Watch
              </Button>
            </Link>
            <Button
              size="sm"
              variant="ghost"
              className="text-red-300"
              onClick={() => setClosing(r)}
              data-testid={`close-${r.code}`}
            >
              <XCircle className="size-4" /> Close
            </Button>
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div>
      <PageTitle title="Live rooms">
        <Button variant="ghost" size="sm" onClick={refresh} aria-label="Refresh">
          <RefreshCw className="size-4" />
        </Button>
      </PageTitle>
      {error && <p className="mb-2 text-sm text-red-400">{error}</p>}
      <DataTable
        data={rooms ?? []}
        columns={columns}
        rowId={(r) => r.code}
        loading={rooms === null}
        empty="No open rooms."
      />
      <Modal
        open={closing !== null}
        onClose={() => setClosing(null)}
        title={`Close room ${closing?.code ?? ''}?`}
      >
        <p className="mb-4 text-sm text-foreground/70">
          Everyone is removed and a running match is recorded as abandoned. This is logged in the
          audit log.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setClosing(null)}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            onClick={() => {
              if (!closing) return;
              void adminApi
                .closeRoom(closing.code)
                .then(refresh)
                .catch((err: unknown) => setError(errorText(err)))
                .finally(() => setClosing(null));
            }}
          >
            Force close
          </Button>
        </div>
      </Modal>
    </div>
  );
}
