// @io-wall-ok build
import { Assert } from './assert';

const crashAssert: Assert = Assert.crash();
const noopAssert: Assert = Assert.noop();

declare global {
  // Build-time flag injected by the bundler; absent in plain Node runs.
  var __DEV__: unknown;
}

const hotAssertState: { enabled: boolean } = { enabled: isDevBuild() };

export function isDevBuild(): boolean {
  const dev = globalThis.__DEV__;
  if (typeof dev === 'boolean') return dev;
  if (typeof process !== 'undefined') {
    const mode = process.env.NODE_ENV;
    if (typeof mode === 'string') return mode !== 'production';
  }
  return false;
}

export function hotAssert(): Assert {
  return hotAssertState.enabled ? crashAssert : noopAssert;
}

export function areHotAssertsEnabled(): boolean {
  return hotAssertState.enabled;
}

export function setHotAssertsEnabled(value: boolean): void {
  hotAssertState.enabled = value;
}
