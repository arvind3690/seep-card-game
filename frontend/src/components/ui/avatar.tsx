import {
  Bird,
  Bot,
  Cat,
  Crown,
  Flame,
  Flower2,
  Gem,
  Moon,
  Rabbit,
  Star,
  Sun,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/** Preset avatars (no uploads): an icon on a gradient disc. */
export const AVATARS: Record<string, { icon: LucideIcon; from: string; to: string }> = {
  default: { icon: Star, from: '#D4AF37', to: '#7a5c12' },
  tiger: { icon: Flame, from: '#f97316', to: '#7c2d12' },
  peacock: { icon: Bird, from: '#0ea5e9', to: '#065f46' },
  elephant: { icon: Gem, from: '#94a3b8', to: '#334155' },
  lotus: { icon: Flower2, from: '#f472b6', to: '#831843' },
  crown: { icon: Crown, from: '#facc15', to: '#854d0e' },
  moon: { icon: Moon, from: '#818cf8', to: '#1e1b4b' },
  sun: { icon: Sun, from: '#fbbf24', to: '#b45309' },
  cat: { icon: Cat, from: '#a3a3a3', to: '#262626' },
  rabbit: { icon: Rabbit, from: '#e5e7eb', to: '#6b7280' },
  bolt: { icon: Zap, from: '#fde047', to: '#a16207' },
};

export const AVATAR_KEYS = Object.keys(AVATARS);

export function Avatar({
  avatar,
  size = 40,
  className,
}: {
  avatar: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const isBot = avatar?.startsWith('bot') ?? false;
  const preset = AVATARS[avatar ?? 'default'] ?? AVATARS.default;
  const Icon = isBot ? Bot : (preset?.icon ?? Star);
  const from = isBot ? '#64748b' : (preset?.from ?? '#D4AF37');
  const to = isBot ? '#1e293b' : (preset?.to ?? '#7a5c12');
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full text-white shadow-inner',
        className,
      )}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 30% 25%, ${from}, ${to})`,
      }}
      aria-hidden
    >
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} />
    </span>
  );
}
