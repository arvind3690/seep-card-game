import { DEFAULT_PORTS } from '@seep/shared';

const defaultBackend = `http://localhost:${DEFAULT_PORTS.backend}`;

export const apiUrl: string = process.env.NEXT_PUBLIC_API_URL ?? defaultBackend;
export const socketUrl: string = process.env.NEXT_PUBLIC_SOCKET_URL ?? defaultBackend;
