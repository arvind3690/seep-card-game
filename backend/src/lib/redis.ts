import { Redis } from 'ioredis';

/** Creates an ioredis client. Commands queue until connected; errors are reported via `onError`. */
export function createRedis(url: string, onError: (error: Error) => void): Redis {
  const client = new Redis(url, { maxRetriesPerRequest: 3, lazyConnect: false });
  client.on('error', onError);
  return client;
}
