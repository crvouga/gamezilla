// @io-wall-ok build
import type { PlatformPorts } from '@libs/app-root-client-ts/wall-client-env';

export async function loadPlatformPorts(): Promise<PlatformPorts | undefined> {
  if (import.meta.env.MODE !== 'mobile') return undefined;
  return (await import('./wall-capacitor')).createPlatformPorts();
}
