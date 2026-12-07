'use client';

import type { Announcement } from '@seep/shared';
import { Megaphone, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { DataTable, type Column } from '@/components/admin/data-table';
import { Badge, errorText, fmtDate, PageTitle } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { adminApi } from '@/lib/admin-api';

export default function AdminAnnouncementsPage() {
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [message, setMessage] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    adminApi
      .announcements()
      .then((r) => setItems(r.items))
      .catch((err: unknown) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);

  const act = useCallback(
    (p: Promise<unknown>) => {
      p.then(load).catch((err: unknown) => setError(errorText(err)));
    },
    [load],
  );

  const columns = useMemo<Column<Announcement>[]>(
    () => [
      {
        id: 'message',
        header: 'Message',
        cell: (a) => <span className="max-w-md">{a.message}</span>,
      },
      {
        id: 'state',
        header: 'State',
        cell: (a) => {
          const expired = a.endsAt !== null && new Date(a.endsAt).getTime() < Date.now();
          return (
            <Badge tone={a.active && !expired ? 'good' : 'neutral'}>
              {expired ? 'expired' : a.active ? 'live' : 'hidden'}
            </Badge>
          );
        },
      },
      { id: 'ends', header: 'Ends', cell: (a) => fmtDate(a.endsAt) },
      { id: 'by', header: 'By', cell: (a) => a.createdBy },
      { id: 'created', header: 'Created', cell: (a) => fmtDate(a.createdAt) },
      {
        id: 'actions',
        header: '',
        className: 'text-right',
        cell: (a) => (
          <span className="flex justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => act(adminApi.updateAnnouncement(a.id, { active: !a.active }))}
            >
              {a.active ? 'Hide' : 'Show'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Delete"
              onClick={() => act(adminApi.deleteAnnouncement(a.id))}
            >
              <Trash2 className="size-4" />
            </Button>
          </span>
        ),
      },
    ],
    [act],
  );

  function create(e: FormEvent): void {
    e.preventDefault();
    act(
      adminApi
        .createAnnouncement(message, endsAt ? new Date(endsAt).toISOString() : null)
        .then(() => {
          setMessage('');
          setEndsAt('');
        }),
    );
  }

  return (
    <div className="space-y-4">
      <PageTitle title="Announcements" />
      <form
        onSubmit={create}
        className="flex flex-wrap items-end gap-2 rounded-lg border border-white/10 p-3"
      >
        <div className="min-w-72 flex-1 space-y-1">
          <Label htmlFor="msg">New lobby banner</Label>
          <Input
            id="msg"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={280}
            placeholder="e.g. Weekend tournament starts Saturday!"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ends">Ends (optional)</Label>
          <input
            id="ends"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="h-11 rounded-md border border-gold/30 bg-black/40 px-2 text-sm"
          />
        </div>
        <Button type="submit" disabled={!message.trim()}>
          <Megaphone className="size-4" /> Publish
        </Button>
      </form>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <DataTable
        data={items ?? []}
        columns={columns}
        rowId={(a) => a.id}
        loading={items === null}
        empty="No announcements yet."
      />
    </div>
  );
}
