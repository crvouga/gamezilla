// @io-wall-ok environment
export type HarnessMode = 'fast' | 'real' | 'stack';

export type OpenHarnessOptions = {
  readonly mode?: HarnessMode;
  readonly snapshot?: string;
  readonly seed?: number;
};

export function resolveHarnessMode(options?: OpenHarnessOptions): HarnessMode {
  if (options?.mode !== undefined) return options.mode;
  const fromEnv = process.env['HARNESS_MODE']?.trim();
  if (fromEnv === 'stack') return 'stack';
  if (fromEnv === 'real' || fromEnv === 'max') return 'real';
  return 'fast';
}

export function isLiveBrowserMode(mode: HarnessMode): boolean {
  return mode === 'real' || mode === 'stack';
}
