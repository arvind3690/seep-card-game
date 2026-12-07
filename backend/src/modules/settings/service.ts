import type { Env } from '../../env';
import type { PrismaClient } from '../../generated/prisma/client';

/** Typed access to `AppSetting` rows (admin-editable in Phase 5), falling back to env defaults. */
export class SettingsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: Env,
  ) {}

  private async read(key: string): Promise<unknown> {
    const row = await this.prisma.appSetting.findUnique({ where: { key } });
    return row?.value;
  }

  private async number(key: string, fallback: number): Promise<number> {
    const value = await this.read(key);
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  }

  turnTimerSeconds(): Promise<number> {
    return this.number('turnTimerSeconds', this.env.TURN_TIMER_SECONDS);
  }

  dailyChipAmount(): Promise<number> {
    return this.number('dailyChipAmount', this.env.DAILY_CHIPS);
  }

  async maintenanceMode(): Promise<boolean> {
    return (await this.read('maintenanceMode')) === true;
  }
}
