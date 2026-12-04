// @io-wall-ok build
const env: {
  readonly VITE_TEST_HOOKS?: unknown;
  readonly NODE_ENV?: unknown;
} = import.meta.env;

export const PUZZLE_TEST_ENABLED: boolean =
  env.VITE_TEST_HOOKS === '1' || env.NODE_ENV === 'test';
