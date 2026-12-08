/** Cheap liveness probe for the container health check (no page rendering). */
export const dynamic = 'force-static';

export function GET(): Response {
  return new Response('ok', { headers: { 'content-type': 'text/plain' } });
}
