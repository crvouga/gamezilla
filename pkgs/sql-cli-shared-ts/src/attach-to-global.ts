// @io-wall-ok dynamic
import type { SqlCliFn } from './types';

export type AttachToGlobalConfig = {
  name?: string;
};

export function attachToGlobal(
  sql: SqlCliFn,
  config: AttachToGlobalConfig = {}
): void {
  const name = config.name ?? 'q';
  Reflect.set(globalThis, name, sql);

  const win = Reflect.get(globalThis, 'window');
  if (win !== undefined && win !== null && typeof win === 'object') {
    Reflect.set(win, name, sql);
  }
}
