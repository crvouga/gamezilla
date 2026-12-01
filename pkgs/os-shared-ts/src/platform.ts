// @io-wall-ok platform
export type Platform = 'darwin' | 'linux' | 'win32';

export function currentPlatform(): Platform {
  const p = process.platform;
  if (p === 'darwin' || p === 'linux' || p === 'win32') return p;
  throw new Error(`Unsupported platform: ${p}`);
}
