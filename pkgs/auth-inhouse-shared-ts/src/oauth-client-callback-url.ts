export function nativeSsoCallbackUrl(deepLinkScheme: string): string {
  return `${deepLinkScheme}://sso-callback`;
}

export function oauthClientCallbackUrl(
  origin: string | undefined,
  deepLinkScheme: string
): string {
  const native = nativeSsoCallbackUrl(deepLinkScheme);
  if (origin === undefined) return native;
  const trimmed = origin.trim().replace(/\/$/, '');
  if (trimmed.length === 0) return native;
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return native;
  }
  return `${trimmed}/sso-callback`;
}
