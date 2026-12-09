import { classify } from './classify';
import { injectManagedColumns } from './inject-managed-columns';
import type { MutationDb, MutationEnv } from './mutations-types';
import {
  type WrapMutationDbOptions,
  type WrappedMutationDb,
  wrapMutationDbWithFallback,
} from './write-capture';

export { classify } from './classify';
export { injectManagedColumns } from './inject-managed-columns';
export type {
  WrapMutationDbOptions,
  WrappedMutationDb,
} from './write-capture';

const EAGER_AST_FALLBACK = Promise.resolve({ classify, injectManagedColumns });

export function wrapMutationDb(
  tx: MutationDb,
  env: MutationEnv,
  options: WrapMutationDbOptions = {}
): WrappedMutationDb {
  return wrapMutationDbWithFallback(tx, env, () => EAGER_AST_FALLBACK, options);
}
