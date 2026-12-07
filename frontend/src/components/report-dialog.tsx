'use client';

import { REPORT_REASONS, type RoomView } from '@seep/shared';
import { Flag } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { ApiError, api } from '@/lib/api';

const REASON_LABEL: Record<(typeof REPORT_REASONS)[number], string> = {
  CHAT_ABUSE: 'Abusive chat',
  CHEATING: 'Cheating / collusion',
  NAME: 'Offensive name',
  OTHER: 'Something else',
};

/** "Report a player" button + dialog. Reports go to the admin review queue. */
export function ReportButton({
  room,
  myUserId,
  className,
}: {
  room: RoomView;
  myUserId: string;
  className?: string;
}) {
  const others = room.seats.filter((s) => s.kind === 'HUMAN' && s.userId && s.userId !== myUserId);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>('CHAT_ABUSE');
  const [details, setDetails] = useState('');
  const [result, setResult] = useState<string | null>(null);
  if (others.length === 0) return null;

  async function send(): Promise<void> {
    try {
      await api.report({
        targetUserId: target || others[0]?.userId || '',
        reason,
        details,
        roomCode: room.code,
      });
      setResult('Thanks — an admin will review it.');
      setDetails('');
    } catch (err) {
      setResult(err instanceof ApiError ? err.message : 'Could not send the report.');
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label="Report a player"
        className={className}
      >
        <Flag className="size-4" />
      </Button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setResult(null);
        }}
        title="Report a player"
      >
        {result ? (
          <p className="text-sm">{result}</p>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="report-target">Player</Label>
              <select
                id="report-target"
                value={target || others[0]?.userId || ''}
                onChange={(e) => setTarget(e.target.value)}
                className="h-10 w-full rounded-md border border-gold/30 bg-black/40 px-2 text-sm"
              >
                {others.map((s) => (
                  <option key={s.seat} value={s.userId ?? ''}>
                    {s.username}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="report-reason">Reason</Label>
              <select
                id="report-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value as (typeof REPORT_REASONS)[number])}
                className="h-10 w-full rounded-md border border-gold/30 bg-black/40 px-2 text-sm"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {REASON_LABEL[r]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="report-details">What happened? (optional)</Label>
              <textarea
                id="report-details"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={1000}
                className="h-20 w-full rounded-md border border-gold/30 bg-black/40 p-2 text-sm"
              />
            </div>
            <Button className="w-full" onClick={() => void send()}>
              Send report
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}
