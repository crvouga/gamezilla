import { Assert } from './assert';

const crashAssert: Assert = Assert.crash();
const noopAssert: Assert = Assert.noop();

let enabled: boolean = isDevBuild();

export function isDevBuild(): boolean {
  const dev = (globalThis as { __DEV__?: unknown }).__DEV__;
  if (typeof dev === 'boolean') return dev;
  if (typeof process !== 'undefined') {
    const env = (process as { env?: { NODE_ENV?: string } }).env;
    if (env && typeof env.NODE_ENV === 'string') {
      return env.NODE_ENV !== 'production';
    }
  }
  return false;
}

export function hotAssert(): Assert {
  return enabled ? crashAssert : noopAssert;
}

export function areHotAssertsEnabled(): boolean {
  return enabled;
}

export function setHotAssertsEnabled(value: boolean): void {
  enabled = value;
}
