'use client';

import { Settings, Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { CardBackArt } from '@/components/cards/card-art';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { cn } from '@/lib/utils';
import { useSettings, type CardBack } from '@/stores/settings-store';

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2 text-sm">
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-[#D4AF37]"
      />
    </label>
  );
}

export function SettingsPanel() {
  const s = useSettings();
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => s.set({ muted: !s.muted })}
          aria-label={s.muted ? 'Unmute' : 'Mute'}
          className="rounded p-1 text-gold hover:bg-white/5"
        >
          {s.muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.volume}
          onChange={(e) => s.set({ volume: Number(e.target.value), muted: false })}
          aria-label="Volume"
          className="flex-1 accent-[#D4AF37]"
        />
      </div>
      <Toggle
        label="Four-colour deck (colour-blind friendly)"
        checked={s.fourColor}
        onChange={(v) => s.set({ fourColor: v })}
      />
      <label className="flex items-center justify-between gap-4 py-2 text-sm">
        <span>Reduced motion</span>
        <select
          value={s.reducedMotion}
          onChange={(e) => s.set({ reducedMotion: e.target.value as 'system' | 'on' | 'off' })}
          className="rounded border border-gold/30 bg-black/40 px-2 py-1"
        >
          <option value="system">Follow system</option>
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
      </label>
      <label className="flex items-center justify-between gap-4 py-2 text-sm">
        <span>Sort my hand by</span>
        <select
          value={s.sortMode}
          onChange={(e) => s.set({ sortMode: e.target.value as 'suit' | 'value' })}
          className="rounded border border-gold/30 bg-black/40 px-2 py-1"
        >
          <option value="suit">Suit</option>
          <option value="value">Value</option>
        </select>
      </label>
      <div>
        <p className="mb-2 text-sm">Card back</p>
        <div className="flex gap-3">
          {(['royal', 'emerald', 'onyx'] as CardBack[]).map((back) => (
            <button
              key={back}
              type="button"
              onClick={() => s.set({ cardBack: back })}
              aria-label={`${back} card back`}
              aria-pressed={s.cardBack === back}
              className={cn('rounded-md p-1', s.cardBack === back && 'ring-2 ring-gold')}
            >
              <BackPreview back={back} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function BackPreview({ back }: { back: CardBack }) {
  return (
    <div style={{ width: 44, height: 62 }} className="overflow-hidden rounded-[7%]">
      <CardBackArt style={back} />
    </div>
  );
}

export function SettingsButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label="Settings"
        className={className}
      >
        <Settings className="size-4" />
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Settings">
        <SettingsPanel />
      </Modal>
    </>
  );
}
