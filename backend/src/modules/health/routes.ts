import { healthResponseSchema, type HealthResponse } from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/health', async (): Promise<HealthResponse> => {
    return healthResponseSchema.parse({
      status: 'ok',
      service: 'seep-backend',
      time: new Date().toISOString(),
    });
  });
};
