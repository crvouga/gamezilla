// @io-wall-ok build
const env: unknown = import.meta.env;

function readEnvString(source: unknown, key: string): string | undefined {
  if (typeof source !== 'object' || source === null) return undefined;
  const value: unknown = Reflect.get(source, key);
  return typeof value === 'string' ? value : undefined;
}

export const TEST_HOOKS_ENABLED =
  readEnvString(env, 'VITE_TEST_HOOKS') === '1' ||
  readEnvString(env, 'NODE_ENV') === 'test';
