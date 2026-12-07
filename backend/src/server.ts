import { buildApp } from './app';
import { loadEnv } from './env';

async function main(): Promise<void> {
  const env = loadEnv();
  const { fastify, ctx } = await buildApp(env);
  process.on('unhandledRejection', (reason) => {
    fastify.log.error({ err: reason }, 'unhandled rejection');
    ctx.errors.capture(reason, { tags: { kind: 'unhandledRejection' } });
  });

  const shutdown = async (): Promise<void> => {
    await fastify.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  await fastify.listen({ host: env.HOST, port: env.PORT });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
