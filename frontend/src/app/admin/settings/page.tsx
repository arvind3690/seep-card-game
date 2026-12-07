'use client';

import {
  defaultRuleConfig,
  TABLE_MODES,
  type AdminSettings,
  type RuleConfig,
  type TableMode,
} from '@seep/shared';
import { AlertTriangle, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { errorText, PageTitle } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { adminApi } from '@/lib/admin-api';
import { cn } from '@/lib/utils';

type NumberRule =
  'seepValue' | 'seepFirstPlay' | 'seepLastPlay' | 'baaziTarget' | 'minimumPoints' | 'targetScore';
const NUMBER_RULES: { key: NumberRule; label: string; modes: TableMode[] }[] = [
  { key: 'seepValue', label: 'Seep value', modes: ['FOUR', 'THREE', 'TWO'] },
  { key: 'seepFirstPlay', label: 'Seep on the opening move', modes: ['FOUR', 'THREE', 'TWO'] },
  { key: 'seepLastPlay', label: 'Seep on the last play', modes: ['FOUR', 'THREE', 'TWO'] },
  { key: 'baaziTarget', label: 'Baazi target (lead)', modes: ['FOUR', 'TWO'] },
  { key: 'minimumPoints', label: 'Minimum rule points', modes: ['FOUR', 'TWO'] },
  { key: 'targetScore', label: 'Target score', modes: ['THREE'] },
];
type BoolRule = 'minimumRule' | 'rebidSecondHalf' | 'allowBreakPartnerHouse';
const BOOL_RULES: { key: BoolRule; label: string; modes: TableMode[] }[] = [
  { key: 'minimumRule', label: 'Minimum rule', modes: ['FOUR', 'TWO', 'THREE'] },
  { key: 'rebidSecondHalf', label: 'Rebid in the second half', modes: ['TWO'] },
  { key: 'allowBreakPartnerHouse', label: "May raise a partner's house", modes: ['FOUR'] },
];
const MODE_LABEL: Record<TableMode, string> = {
  FOUR: '4 players',
  THREE: '3 players',
  TWO: '2 players',
};

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [mode, setMode] = useState<TableMode>('FOUR');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    adminApi
      .settings()
      .then(setSettings)
      .catch((err: unknown) => setMessage({ ok: false, text: errorText(err) }));
  }, []);

  if (!settings) return <p className="text-sm text-foreground/60">{message?.text ?? 'Loading…'}</p>;
  const rules: RuleConfig = { ...defaultRuleConfig(mode), ...settings.defaultRules[mode] };

  function setRule<K extends keyof RuleConfig>(key: K, value: RuleConfig[K]): void {
    if (!settings) return;
    const base = defaultRuleConfig(mode);
    // Only store values that differ from the engine defaults.
    const merged: Partial<RuleConfig> = { ...settings.defaultRules[mode], [key]: value };
    const overrides = Object.fromEntries(
      Object.entries(merged).filter(([k, v]) => base[k as keyof RuleConfig] !== v),
    ) as Partial<RuleConfig>;
    setSettings({ ...settings, defaultRules: { ...settings.defaultRules, [mode]: overrides } });
  }

  async function save(): Promise<void> {
    if (!settings) return;
    try {
      setSettings(await adminApi.saveSettings(settings));
      setMessage({ ok: true, text: 'Saved. New rooms use these settings.' });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) });
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle title="Game settings">
        <Button size="sm" onClick={() => void save()} data-testid="save-settings">
          <Save className="size-4" /> Save
        </Button>
      </PageTitle>
      {message && (
        <p className={cn('text-sm', message.ok ? 'text-emerald-300' : 'text-red-400')}>
          {message.text}
        </p>
      )}

      <section
        className={cn(
          'flex items-center gap-3 rounded-lg border p-3',
          settings.maintenanceMode ? 'border-red-500/50 bg-red-500/10' : 'border-white/10',
        )}
      >
        <AlertTriangle
          className={cn('size-5', settings.maintenanceMode ? 'text-red-300' : 'text-foreground/40')}
        />
        <div className="flex-1">
          <p className="text-sm font-semibold">Maintenance mode</p>
          <p className="text-xs text-foreground/60">
            Blocks new rooms and shows a banner in the lobby. Running games continue.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            role="switch"
            checked={settings.maintenanceMode}
            onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
            className="size-5 accent-[#D4AF37]"
            aria-label="Maintenance mode"
          />
          {settings.maintenanceMode ? 'On' : 'Off'}
        </label>
      </section>

      <label className="flex items-center gap-3 rounded-lg border border-white/10 p-3 text-sm">
        <input
          type="checkbox"
          checked={settings.profanityFilter}
          onChange={(e) => setSettings({ ...settings, profanityFilter: e.target.checked })}
          className="size-5 accent-[#D4AF37]"
          aria-label="Profanity filter"
        />
        <span>
          <span className="font-semibold">Profanity filter</span>
          <span className="block text-xs text-foreground/60">
            Masks offensive words in table chat.
          </span>
        </span>
      </label>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="timer">Default turn timer (s)</Label>
          <Input
            id="timer"
            type="number"
            min={10}
            max={120}
            value={settings.turnTimerSeconds}
            onChange={(e) => setSettings({ ...settings, turnTimerSeconds: Number(e.target.value) })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="grace">Reconnect grace (s)</Label>
          <Input
            id="grace"
            type="number"
            min={15}
            max={600}
            value={settings.reconnectGraceSeconds}
            onChange={(e) =>
              setSettings({ ...settings, reconnectGraceSeconds: Number(e.target.value) })
            }
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="daily">Daily free chips (virtual)</Label>
          <Input
            id="daily"
            type="number"
            min={0}
            max={100000}
            value={settings.dailyChipAmount}
            onChange={(e) => setSettings({ ...settings, dailyChipAmount: Number(e.target.value) })}
          />
        </div>
      </section>

      <section className="space-y-3 rounded-lg border border-white/10 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">Default rules for new rooms</h2>
          <div className="ml-auto flex rounded-md bg-black/40 p-0.5">
            {TABLE_MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  'rounded px-3 py-1 text-xs',
                  mode === m ? 'bg-gold text-black' : 'text-foreground/70',
                )}
              >
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-foreground/50">
          Room creators can still change these per room. Values equal to the standard rules are not
          stored.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {NUMBER_RULES.filter((r) => r.modes.includes(mode)).map((r) => (
            <div key={r.key} className="space-y-1">
              <Label htmlFor={r.key}>{r.label}</Label>
              <Input
                id={r.key}
                type="number"
                min={0}
                value={rules[r.key]}
                onChange={(e) => setRule(r.key, Number(e.target.value))}
              />
            </div>
          ))}
          {BOOL_RULES.filter((r) => r.modes.includes(mode)).map((r) => (
            <label key={r.key} className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                checked={rules[r.key]}
                onChange={(e) => setRule(r.key, e.target.checked)}
                className="size-4 accent-[#D4AF37]"
              />
              {r.label}
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
