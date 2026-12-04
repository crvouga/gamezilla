const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'] as const;

function withLoopbackNames(origin: string): readonly string[] {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return [origin];
  }
  if (
    url.protocol !== 'http:' ||
    !LOOPBACK_HOSTS.some((host) => host === url.hostname)
  )
    return [origin];
  const port = url.port === '' ? '' : `:${url.port}`;
  return LOOPBACK_HOSTS.map((host) => `http://${host}${port}`);
}

export function buildAuthTrustedOrigins(args: {
  readonly apiBaseURL: string;
  readonly clientWebOrigins?: readonly string[];
  readonly clientSchemes: readonly string[];
}): string[] {
  const origins = new Set<string>([
    ...args.clientSchemes.flatMap((scheme) => [
      `${scheme}://`,
      `${scheme}://*`,
    ]),
    'exp://',
    'exp://**',
    'http://localhost:8081',
    'http://127.0.0.1:8081',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    args.apiBaseURL.replace(/\/$/, ''),
  ]);
  for (const origin of args.clientWebOrigins ?? []) {
    const trimmed = origin.trim().replace(/\/$/, '');
    if (trimmed.length === 0) continue;
    for (const named of withLoopbackNames(trimmed)) origins.add(named);
  }
  return [...origins];
}

function isSchemeWildcard(entry: string): boolean {
  return entry.endsWith('://**') || entry.endsWith('://*');
}

function matchesTrustedEntry(entry: string, parsed: URL): boolean {
  if (isSchemeWildcard(entry)) {
    const scheme = entry.slice(0, entry.indexOf('://') + 3);
    return parsed.href.startsWith(scheme) || parsed.protocol === scheme;
  }
  if (entry.endsWith('://')) {
    return parsed.protocol === entry || parsed.href.startsWith(entry);
  }
  return (
    parsed.origin === entry ||
    parsed.href.startsWith(`${entry}/`) ||
    parsed.href === entry
  );
}

export function isTrustedCallbackUrl(
  callbackUrl: string,
  trustedOrigins: readonly string[]
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(callbackUrl);
  } catch {
    return false;
  }
  for (const entry of trustedOrigins) {
    if (matchesTrustedEntry(entry, parsed)) return true;
  }
  return false;
}
