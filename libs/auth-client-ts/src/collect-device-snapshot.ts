import { wallWebUserAgent } from '@pkgs/device-client-ts/wall-web-device';

function put(
  attrs: Record<string, string>,
  key: string,
  value: string | null
): void {
  if (value !== null) attrs[key] = value;
}

export function collectDeviceSnapshot(): Record<string, string> {
  const attrs: Record<string, string> = {};
  put(attrs, 'platform', 'web');
  put(attrs, 'user_agent', wallWebUserAgent());
  return attrs;
}
