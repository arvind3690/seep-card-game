import { createPrismaClient } from '../src/db';

/** Seeds default app settings. Admin + demo users are added in Phase 2. */
async function main(): Promise<void> {
  const prisma = createPrismaClient();
  try {
    await prisma.appSetting.upsert({
      where: { key: 'turnTimerSeconds' },
      update: {},
      create: { key: 'turnTimerSeconds', value: 30 },
    });
    await prisma.appSetting.upsert({
      where: { key: 'reconnectGraceSeconds' },
      update: {},
      create: { key: 'reconnectGraceSeconds', value: 90 },
    });
    console.log('Seed complete.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
