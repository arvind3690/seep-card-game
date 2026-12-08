import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/env';

describe('environment', () => {
  it('refuses development or weak JWT secrets in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/JWT_ACCESS_SECRET/);
    const strong = 'x'.repeat(40);
    expect(() =>
      loadEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: strong, JWT_REFRESH_SECRET: strong }),
    ).toThrow(/different/);
    expect(
      loadEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: strong,
        JWT_REFRESH_SECRET: 'y'.repeat(40),
      }).NODE_ENV,
    ).toBe('production');
    expect(loadEnv({ NODE_ENV: 'development' }).JWT_ACCESS_SECRET).toBe(
      'dev-access-secret-change-me',
    );
  });

  it('validates the cookie path prefix', () => {
    expect(loadEnv({ COOKIE_PATH_PREFIX: '/api' }).COOKIE_PATH_PREFIX).toBe('/api');
    expect(() => loadEnv({ COOKIE_PATH_PREFIX: 'api/' })).toThrow();
  });
});
