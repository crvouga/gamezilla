// @io-wall-ok environment
import type { ProductHostName } from './ports';

export type HarnessMode = 'fast' | 'real' | 'stack';

export type OpenHarnessOptions = {
  readonly mode?: HarnessMode;
  readonly snapshot?: string;
  readonly seed?: number;
};

export function resolveHarnessMode(
  options?: OpenHarnessOptions,
  env: NodeJS.ProcessEnv = process.env
): HarnessMode {
  if (options?.mode === 'fast') return 'fast';
  const requested = env['HARNESS_MODE']?.trim();
  const mode = requested === 'max' ? 'real' : requested;
  if (options?.mode !== undefined && options.mode !== mode)
    throw new Error(
      'Live harness modes require the test:stack or test:max launcher'
    );
  if (mode === 'stack') {
    if (!env['LOCALHOST_STACK_MANIFEST']?.trim())
      throw new Error('Use test:stack to supply LOCALHOST_STACK_MANIFEST');
    return mode;
  }
  if (mode === 'real') {
    if (!env['HARNESS_PRELOAD']?.trim())
      throw new Error('Use test:max to supply HARNESS_PRELOAD');
    return mode;
  }
  return 'fast';
}

export function harnessHost(mode: HarnessMode): ProductHostName {
  return isLiveBrowserMode(mode) ? 'bun-webview' : 'in-process';
}

export function isLiveBrowserMode(mode: HarnessMode): boolean {
  return mode === 'real' || mode === 'stack';
}
