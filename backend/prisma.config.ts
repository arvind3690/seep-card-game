import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Fallback matches docker-compose.yml so `prisma generate` works without a .env file.
    url: process.env.DATABASE_URL ?? 'postgresql://seep:seep@localhost:5432/seep?schema=public',
  },
});
