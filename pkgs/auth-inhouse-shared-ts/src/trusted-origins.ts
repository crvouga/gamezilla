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
  const origin = parsed.origin;
  const href = parsed.href;
  for (const entry of trustedOrigins) {
    if (entry.endsWith('://**') || entry.endsWith('://*')) {
      const scheme = entry.slice(0, entry.indexOf('://') + 3);
      if (href.startsWith(scheme) || parsed.protocol === scheme) return true;
      continue;
    }
    if (entry.endsWith('://')) {
      if (parsed.protocol === entry || href.startsWith(entry)) return true;
      continue;
    }
    if (origin === entry || href.startsWith(`${entry}/`) || href === entry) {
      return true;
    }
  }
  return false;
}
