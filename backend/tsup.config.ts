import { defineConfig } from 'tsup';

export default defineConfig({
  // The seed script is bundled too, so production images can seed without tsx.
  entry: { server: 'src/server.ts', seed: 'prisma/seed.ts' },
  format: ['esm'],
  target: 'node24',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // @seep/shared ships TypeScript source, so bundle it into the server build.
  noExternal: ['@seep/shared'],
});
