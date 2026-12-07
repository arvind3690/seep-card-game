'use client';

import type { AuditEntry } from '@seep/shared';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { DataTable, Pager, type Column } from '@/components/admin/data-table';
import { Badge, errorText, fmtDate, PageTitle } from '@/components/admin/ui';
import { adminApi } from '@/lib/admin-api';

const LIMIT = 50;
const ACTIONS = ['', 'user.', 'room.', 'report.', 'settings.', 'announcement.'];

function targetLink(e: AuditEntry) {
  if (!e.targetId) return e.targetType;
  if (e.targetType === 'user') {
    return (
      <Link href={`/admin/users/${e.targetId}`} className="text-gold underline">
        user {e.targetId.slice(0, 8)}…
      </Link>
    );
  }
  return `${e.targetType} ${e.targetId}`;
}

export default function AdminAuditPage() {
  const [action, setAction] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ items: AuditEntry[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    adminApi
      .audit({ action: action || undefined, limit: LIMIT, offset })
      .then((d) => {
        if (live) setData(d);
      })
      .catch((err: unknown) => {
        if (live) setError(errorText(err));
      });
    return () => {
      live = false;
    };
  }, [action, offset]);

  const columns = useMemo<Column<AuditEntry>[]>(
    () => [
      { id: 'when', header: 'When', cell: (e) => fmtDate(e.createdAt) },
      { id: 'admin', header: 'Admin', cell: (e) => e.admin.username },
      { id: 'action', header: 'Action', cell: (e) => <Badge tone="gold">{e.action}</Badge> },
      { id: 'target', header: 'Target', cell: targetLink },
      {
        id: 'details',
        header: 'Details',
        cell: (e) => (
          <code className="line-clamp-2 max-w-md text-[10px] break-all text-foreground/60">
            {e.details === null || e.details === undefined ? '' : JSON.stringify(e.details)}
          </code>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-3">
      <PageTitle title="Audit log">
        <select
          className="h-9 rounded-md border border-gold/30 bg-black/40 px-2 text-xs"
          value={action}
          aria-label="Action"
          onChange={(e) => {
            setAction(e.target.value);
            setOffset(0);
          }}
        >
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a ? `${a}*` : 'All actions'}
            </option>
          ))}
        </select>
      </PageTitle>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <DataTable
        data={data?.items ?? []}
        columns={columns}
        rowId={(e) => e.id}
        loading={data === null}
        empty="No admin actions yet."
      />
      {data && <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />}
    </div>
  );
}
