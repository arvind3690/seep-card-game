'use client';

import { defaultRuleConfig, type RuleConfig, type TableMode } from '@seep/shared';
import type { ReactNode } from 'react';
import { Label } from '@/components/ui/input';

const select = 'h-11 w-full rounded-md border border-gold/30 bg-black/40 px-3 text-sm';

function Choice({
  id,
  label,
  value,
  options,
  onChange,
  format = (v) => `${v} points`,
}: {
  id: string;
  label: string;
  value: number;
  options: number[];
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const all = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className={select}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {all.map((v) => (
          <option key={v} value={v}>
            {format(v)}
          </option>
        ))}
      </select>
    </div>
  );
}

function Toggle({
  id,
  checked,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label htmlFor={id} className="flex items-center gap-3 self-end pb-3 text-sm">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[#D4AF37]"
      />
      {children}
    </label>
  );
}

/**
 * Rule choices for a table size (room creation and the host's rules editor). `value` holds overrides on top of the
 * engine defaults for `mode`; only house rules that RULES.md marks configurable are offered.
 */
export function RuleOptions({
  mode,
  value,
  onChange,
}: {
  mode: TableMode;
  value: Partial<RuleConfig>;
  onChange: (next: Partial<RuleConfig>) => void;
}) {
  const rules: RuleConfig = { ...defaultRuleConfig(mode), ...value };
  const set = <K extends keyof RuleConfig>(key: K, v: RuleConfig[K]): void =>
    onChange({ ...value, [key]: v });
  const thirty = rules.variant === 'THIRTY';
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="variant">Variant</Label>
        <select
          id="variant"
          className={select}
          value={rules.variant}
          onChange={(e) => set('variant', e.target.value === 'THIRTY' ? 'THIRTY' : 'HUNDRED')}
        >
          <option value="HUNDRED">100 points (classic)</option>
          <option value="THIRTY" disabled={mode === 'THREE'}>
            30 points (Punjab){mode === 'THREE' ? ' — 2 or 4 players' : ''}
          </option>
        </select>
      </div>
      {thirty ? (
        <>
          <Choice
            id="thirty-lead"
            label="Win at a lead of"
            value={rules.thirtyLeadTarget}
            options={[30, 60, 90]}
            onChange={(v) => set('thirtyLeadTarget', v)}
          />
          <Toggle
            id="thirty-split"
            checked={rules.thirtySplitCardsOnTie}
            onChange={(v) => set('thirtySplitCardsOnTie', v)}
          >
            Split the 4 “more cards” points on a 26–26 tie
          </Toggle>
        </>
      ) : mode === 'THREE' ? (
        <Choice
          id="target"
          label="Play to"
          value={rules.targetScore}
          options={[100, 200, 300]}
          onChange={(v) => set('targetScore', v)}
        />
      ) : (
        <Choice
          id="baazi"
          label="Baazi (lead to win)"
          value={rules.baaziTarget}
          options={[50, 100, 150, 200]}
          onChange={(v) => set('baaziTarget', v)}
        />
      )}
      {!thirty && (
        <Choice
          id="seep-value"
          label="Seep value"
          value={rules.seepValue}
          options={[25, 50, 75, 100]}
          onChange={(v) => set('seepValue', v)}
        />
      )}
      {!thirty && (
        <Toggle
          id="minimum-rule"
          checked={rules.minimumRule}
          onChange={(v) => set('minimumRule', v)}
        >
          Minimum rule (under {rules.minimumPoints} points{' '}
          {mode === 'THREE' ? 'scores nothing' : 'loses the baazi'})
        </Toggle>
      )}
      {mode === 'TWO' && (
        <Toggle
          id="rebid"
          checked={rules.rebidSecondHalf}
          onChange={(v) => set('rebidSecondHalf', v)}
        >
          New bid for the second half (reserve hands)
        </Toggle>
      )}
    </>
  );
}

/** Short human summary of a room's rules. */
export function rulesSummary(mode: TableMode, rules: RuleConfig): string {
  if (rules.variant === 'THIRTY') return `30-point (Punjab) · win at +${rules.thirtyLeadTarget}`;
  const parts = [
    mode === 'THREE' ? `Play to ${rules.targetScore}` : `Baazi ${rules.baaziTarget}`,
    `Seep ${rules.seepValue}`,
  ];
  if (rules.minimumRule) parts.push('minimum rule');
  if (mode === 'TWO' && rules.rebidSecondHalf) parts.push('second-half rebid');
  return parts.join(' · ');
}
