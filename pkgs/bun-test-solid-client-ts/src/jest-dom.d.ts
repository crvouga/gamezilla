import type { expect } from 'bun:test';
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';

declare module 'bun:test' {
  /* oxlint-disable typescript/consistent-type-definitions, typescript/no-empty-object-type */
  interface Matchers<T = unknown>
    extends TestingLibraryMatchers<
      ReturnType<typeof expect.stringContaining>,
      T
    > {}
  /* oxlint-enable typescript/consistent-type-definitions, typescript/no-empty-object-type */
}
