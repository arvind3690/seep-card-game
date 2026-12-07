'use client';

import type { AdminUserRow } from '@seep/shared';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { DataTable, Pager, type Column } from '@/components/admin/data-table';
import { Badge, errorText, fmtDate, PageTitle } from '@/components/admin/ui';
import { Avatar } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { adminApi } from '@/lib/admin-api';

const LIMIT = 50;
const select = 'h-9 rounded-md border border-gold/30 bg-black/40 px-2 text-xs';

export default function AdminUsersPage() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [banned, setBanned] = useState('');
  const [guest, setGuest] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ items: AdminUserRow[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q);
      setOffset(0);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let live = true;
    adminApi
      .users({ q: query, role, banned, guest, limit: LIMIT, offset })
      .then((d) => {
        if (live) setData(d);
      })
      .catch((err: unknown) => {
        if (live) setError(errorText(err));
      });
    return () => {
      live = false;
    };
  }, [query, role, banned, guest, offset]);

  const columns = useMemo<Column<AdminUserRow>[]>(
    () => [
      {
        id: 'user',
        header: 'User',
        cell: (u) => (
          <span className="flex items-center gap-2">
            <Avatar avatar={u.avatar} size={22} /> {u.username}
          </span>
        ),
      },
      {
        id: 'email',
        header: 'Email',
        cell: (u) => u.email ?? <span className="text-foreground/40">guest</span>,
      },
      {
        id: 'flags',
        header: 'Flags',
        cell: (u) => (
          <span className="flex gap-1">
            {u.role === 'ADMIN' && <Badge tone="gold">ADMIN</Badge>}
            {u.isGuest && <Badge>guest</Badge>}
            {u.bannedUntil && <Badge tone="bad">banned</Badge>}
          </span>
        ),
      },
      {
        id: 'chips',
        header: 'Chips',
        className: 'text-right',
        cell: (u) => u.chips.toLocaleString(),
      },
      {
        id: 'games',
        header: 'Won / played',
        className: 'text-right',
        cell: (u) => `${u.stats.gamesWon} / ${u.stats.gamesPlayed}`,
      },
      { id: 'created', header: 'Joined', cell: (u) => fmtDate(u.createdAt) },
    ],
    [],
  );

  function filter(set: (v: string) => void, value: string): void {
    set(value);
    setOffset(0);
  }

  return (
    <div className="space-y-3">
      <PageTitle title="Users" />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="absolute top-2.5 left-2 size-4 text-foreground/40" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, email or id"
            className="h-9 pl-8"
            aria-label="Search users"
          />
        </div>
        <select
          className={select}
          value={role}
          onChange={(e) => filter(setRole, e.target.value)}
          aria-label="Role"
        >
          <option value="">Any role</option>
          <option value="USER">Users</option>
          <option value="ADMIN">Admins</option>
        </select>
        <select
          className={select}
          value={banned}
          onChange={(e) => filter(setBanned, e.target.value)}
          aria-label="Ban status"
        >
          <option value="">Any status</option>
          <option value="true">Banned</option>
          <option value="false">Not banned</option>
        </select>
        <select
          className={select}
          value={guest}
          onChange={(e) => filter(setGuest, e.target.value)}
          aria-label="Account type"
        >
          <option value="">Guests and accounts</option>
          <option value="true">Guests</option>
          <option value="false">Registered</option>
        </select>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <DataTable
        data={data?.items ?? []}
        columns={columns}
        rowId={(u) => u.id}
        onRowClick={(u) => router.push(`/admin/users/${u.id}`)}
        loading={data === null}
        empty="No users match."
      />
      {data && <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />}
    </div>
  );
}
