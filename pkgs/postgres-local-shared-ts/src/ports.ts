// @io-wall-ok environment
export const POSTGRES_PORT = Number(process.env['POSTGRES_PORT'] ?? 15_432);

export const POSTGRES_USER = 'postgres';
export const POSTGRES_PASSWORD = 'postgres';
export const POSTGRES_DATABASE = 'local';

export const POSTGRES_LOCAL_PORTS = [POSTGRES_PORT] as const;

export function databaseUrlFor(port: number): string {
  return `postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:${String(port)}/${POSTGRES_DATABASE}?sslmode=disable`;
}

export const LOCAL_DATABASE_URL = databaseUrlFor(POSTGRES_PORT);
