const LIBPQ_TLS_PATH_KEYS = [
  'sslrootcert',
  'sslcert',
  'sslkey',
  'sslcrl',
  'sslidentity',
] as const;

const LIBPQ_SENTINEL_VALUES = new Set<string>(['system']);

function isPostgresProtocol(protocol: string): boolean {
  return protocol === 'postgres:' || protocol === 'postgresql:';
}

function originalSerialized(connection: string | URL): string {
  return typeof connection === 'string' ? connection : connection.toString();
}

function resolvePostgresUrl(connection: string | URL): URL | null {
  if (typeof connection === 'string') {
    return tryParsePostgresUrl(connection);
  }
  if (!isPostgresProtocol(connection.protocol)) return null;
  return new URL(connection.href);
}

function normalizeSslModeForNodePg(url: URL): boolean {
  const sslmode = url.searchParams.get('sslmode');
  if (
    sslmode !== 'require' &&
    sslmode !== 'prefer' &&
    sslmode !== 'verify-ca'
  ) {
    return false;
  }
  url.searchParams.set('sslmode', 'verify-full');
  return true;
}

function stripLibpqTlsSentinels(url: URL): boolean {
  let changed = false;
  for (const key of LIBPQ_TLS_PATH_KEYS) {
    const value = url.searchParams.get(key);
    if (value !== null && LIBPQ_SENTINEL_VALUES.has(value)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  return changed;
}

export function sanitizePostgresUrlForNodePg(connection: string | URL): string {
  const serialized = originalSerialized(connection);
  const url = resolvePostgresUrl(connection);
  if (url === null) return serialized;

  const changed = normalizeSslModeForNodePg(url) || stripLibpqTlsSentinels(url);
  return changed ? url.toString() : serialized;
}

function tryParsePostgresUrl(connection: string): URL | null {
  try {
    const u = new URL(connection);
    if (!isPostgresProtocol(u.protocol)) return null;
    return u;
  } catch {
    return null;
  }
}
