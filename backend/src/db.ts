import { PrismaPg } from '@prisma/adapter-pg';
import { loadEnv } from './env';
import { PrismaClient } from './generated/prisma/client';

export function createPrismaClient(databaseUrl = loadEnv().DATABASE_URL): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
}
