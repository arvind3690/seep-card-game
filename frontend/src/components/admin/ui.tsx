'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <h1 className="font-display text-2xl text-gold">{title}</h1>
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
      <p className="text-[11px] tracking-wide text-foreground/60 uppercase">{label}</p>
      <p className="mt-1 font-display text-2xl text-gold-light">{value}</p>
      {hint && <p className="text-[11px] text-foreground/40">{hint}</p>}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'good' | 'bad' | 'warn' | 'gold';
}) {
  const tones = {
    neutral: 'bg-white/10 text-foreground/80',
    good: 'bg-emerald-500/15 text-emerald-300',
    bad: 'bg-red-500/15 text-red-300',
    warn: 'bg-amber-500/15 text-amber-200',
    gold: 'bg-gold/15 text-gold-light',
  };
  return (
    <span
      className={cn('inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold', tones[tone])}
    >
      {children}
    </span>
  );
}

export function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Something went wrong.';
}

/** Confirm dialog that asks for a reason (stored in the audit log). */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel,
  onClose,
  onConfirm,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function confirm(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason);
      setReason('');
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="space-y-3">
        {description && <p className="text-sm text-foreground/70">{description}</p>}
        {children}
        <div className="space-y-1">
          <Label htmlFor="reason">Reason (audit log)</Label>
          <Input
            id="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why?"
          />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            disabled={busy || reason.trim().length < 3}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function fmtDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString() : '—';
}
