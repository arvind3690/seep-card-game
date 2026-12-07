'use client';

import type { PublicStatus } from '@seep/shared';
import { AlertTriangle, Megaphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const DISMISSED_KEY = 'seep-dismissed-announcements';

function readDismissed(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

/** Maintenance notice and admin announcements, shown under the site header. */
export function StatusBanner() {
  const [status, setStatus] = useState<PublicStatus | null>(null);
  // Read lazily on the client; the banner renders nothing until /status has loaded anyway.
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  useEffect(() => {
    const load = (): void => {
      api
        .status()
        .then(setStatus)
        .catch(() => undefined);
    };
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);
  if (!status) return null;
  const announcements = status.announcements.filter((a) => !dismissed.includes(a.id));
  if (!status.maintenanceMode && announcements.length === 0) return null;

  function dismiss(id: string): void {
    const next = [...dismissed, id];
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next.slice(-50)));
    } catch {
      // Private mode: dismissing only lasts for this page view.
    }
  }

  return (
    <div className="space-y-px" role="status">
      {status.maintenanceMode && (
        <p
          className="flex items-center justify-center gap-2 bg-red-900/70 px-4 py-1.5 text-center text-xs text-red-50"
          data-testid="maintenance-banner"
        >
          <AlertTriangle className="size-3.5" /> Maintenance in progress — new rooms are paused.
          Running games continue.
        </p>
      )}
      {announcements.map((a) => (
        <p
          key={a.id}
          className="flex items-center justify-center gap-2 bg-gold/15 px-4 py-1.5 text-center text-xs text-gold-light"
          data-testid="announcement"
        >
          <Megaphone className="size-3.5 shrink-0" />
          <span>{a.message}</span>
          <button
            type="button"
            aria-label="Dismiss announcement"
            onClick={() => dismiss(a.id)}
            className="ml-2 opacity-70 hover:opacity-100"
          >
            <X className="size-3.5" />
          </button>
        </p>
      ))}
    </div>
  );
}
