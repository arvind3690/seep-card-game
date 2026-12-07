import { createPrismaClient } from '../src/db';
import { loadEnv } from '../src/env';
import { hashPassword } from '../src/modules/auth/password';

const DEMO_USERS = [
  { username: 'Asha', email: 'asha@demo.seep', avatar: 'peacock' },
  { username: 'Dev', email: 'dev@demo.seep', avatar: 'tiger' },
  { username: 'Neel', email: 'neel@demo.seep', avatar: 'elephant' },
  { username: 'Priya', email: 'priya@demo.seep', avatar: 'lotus' },
] as const;
const DEMO_PASSWORD = 'demo-password';

/** Seeds app settings, the admin account (ADMIN_EMAIL / ADMIN_PASSWORD) and a few demo users. Idempotent. */
async function main(): Promise<void> {
  const env = loadEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const settings: Record<string, number | boolean> = {
      turnTimerSeconds: env.TURN_TIMER_SECONDS,
      reconnectGraceSeconds: env.RECONNECT_GRACE_SECONDS,
      dailyChipAmount: env.DAILY_CHIPS,
      maintenanceMode: false,
    };
    for (const [key, value] of Object.entries(settings)) {
      await prisma.appSetting.upsert({ where: { key }, update: {}, create: { key, value } });
    }

    if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
      const email = env.ADMIN_EMAIL.trim().toLowerCase();
      const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
      await prisma.user.upsert({
        where: { email },
        update: { role: 'ADMIN', isGuest: false, passwordHash },
        create: {
          username: 'Admin',
          email,
          passwordHash,
          isGuest: false,
          role: 'ADMIN',
          chips: env.SIGNUP_CHIPS,
          avatar: 'crown',
        },
      });
      console.log(`Admin user ready: ${email}`);
    } else {
      console.log('ADMIN_EMAIL / ADMIN_PASSWORD not set — skipping the admin user.');
    }

    const demoHash = await hashPassword(DEMO_PASSWORD);
    for (const demo of DEMO_USERS) {
      await prisma.user.upsert({
        where: { email: demo.email },
        update: {},
        create: { ...demo, passwordHash: demoHash, isGuest: false, chips: env.SIGNUP_CHIPS },
      });
    }
    console.log(
      `Demo users ready (password "${DEMO_PASSWORD}"): ${DEMO_USERS.map((u) => u.email).join(', ')}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
