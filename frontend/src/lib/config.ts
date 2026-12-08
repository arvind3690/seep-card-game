import { DEFAULT_PORTS } from '@seep/shared';

const defaultBackend = `http://localhost:${DEFAULT_PORTS.backend}`;

/**
 * REST base URL. In production behind the reverse proxy this is a same-origin path such as "/api"
 * (baked in at build time).
 */
export const apiUrl: string = process.env.NEXT_PUBLIC_API_URL ?? defaultBackend;
/** Socket.IO server URL. An empty string means "same origin" (the proxy forwards /socket.io). */
export const socketUrl: string = process.env.NEXT_PUBLIC_SOCKET_URL ?? defaultBackend;
