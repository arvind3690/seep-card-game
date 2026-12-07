import { TABLE_MODES, type AdminSettings, type RuleConfig, type TableMode } from '@seep/shared';
import type { Env } from '../../env';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';

const CACHE_MS = 5_000;

type SettingKey = keyof AdminSettings;
const KEYS: SettingKey[] = [
  'turnTimerSeconds',
  'reconnectGraceSeconds',
  'dailyChipAmount',
  'maintenanceMode',
  'profanityFilter',
  'defaultRules',
];

/**
 * Admin-editable settings (`AppSetting` rows) with env defaults, cached for a few seconds. `current()` is sync for
 * hot paths (timers); it returns the last loaded snapshot.
 */
export class SettingsService {
  private snapshot: AdminSettings;
  private loadedAt = 0;
  private loading: Promise<AdminSettings> | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
  ) {
    this.snapshot = this.defaults();
  }

  private defaults(): AdminSettings {
    return {
      turnTimerSeconds: this.env.TURN_TIMER_SECONDS,
      reconnectGraceSeconds: this.env.RECONNECT_GRACE_SECONDS,
      dailyChipAmount: this.env.DAILY_CHIPS,
      maintenanceMode: false,
      profanityFilter: true,
      defaultRules: { FOUR: {}, THREE: {}, TWO: {} },
    };
  }

  private parse(rows: { key: string; value: unknown }[]): AdminSettings {
    const s = this.defaults();
    for (const { key, value } of rows) {
      if (key === 'turnTimerSeconds' && typeof value === 'number') s.turnTimerSeconds = value;
      if (key === 'reconnectGraceSeconds' && typeof value === 'number')
        s.reconnectGraceSeconds = value;
      if (key === 'dailyChipAmount' && typeof value === 'number') s.dailyChipAmount = value;
      if (key === 'maintenanceMode' && typeof value === 'boolean') s.maintenanceMode = value;
      if (key === 'profanityFilter' && typeof value === 'boolean') s.profanityFilter = value;
      if (key === 'defaultRules' && value && typeof value === 'object') {
        const v = value as Partial<Record<TableMode, Partial<RuleConfig>>>;
        for (const mode of TABLE_MODES) s.defaultRules[mode] = { ...(v[mode] ?? {}) };
      }
    }
    return s;
  }

  /** Last loaded settings (sync; refreshed by `get()`). */
  current(): AdminSettings {
    return this.snapshot;
  }

  async get(): Promise<AdminSettings> {
    if (Date.now() - this.loadedAt < CACHE_MS) return this.snapshot;
    this.loading ??= this.prisma.appSetting
      .findMany({ where: { key: { in: KEYS } } })
      .then((rows) => {
        this.snapshot = this.parse(rows);
        this.loadedAt = Date.now();
        return this.snapshot;
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }

  async update(patch: Partial<AdminSettings>): Promise<AdminSettings> {
    for (const key of KEYS) {
      const value = patch[key];
      if (value === undefined) continue;
      const json = JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
      await this.prisma.appSetting.upsert({
        where: { key },
        update: { value: json },
        create: { key, value: json },
      });
    }
    this.loadedAt = 0;
    return this.get();
  }

  async turnTimerSeconds(): Promise<number> {
    return (await this.get()).turnTimerSeconds;
  }

  async dailyChipAmount(): Promise<number> {
    return (await this.get()).dailyChipAmount;
  }

  async maintenanceMode(): Promise<boolean> {
    return (await this.get()).maintenanceMode;
  }

  async defaultRules(mode: TableMode): Promise<Partial<RuleConfig>> {
    return (await this.get()).defaultRules[mode];
  }
}
