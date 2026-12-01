// @io-wall-ok build
const env = import.meta.env as { VITE_TEST_HOOKS?: string; NODE_ENV?: string };

export const PUZZLE_TEST_ENABLED: boolean =
  env.VITE_TEST_HOOKS === '1' || env.NODE_ENV === 'test';
