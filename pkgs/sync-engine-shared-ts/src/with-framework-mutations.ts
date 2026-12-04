import { FRAMEWORK_MUTATIONS } from './acknowledge-write-rejection';
import { mutationRegistry } from './mutations-registry';
import type { MutationRegistry } from './mutations-types';

export function withFrameworkMutations(
  product: MutationRegistry
): MutationRegistry {
  const productList = Object.values(product);
  const frameworkNames = new Set(FRAMEWORK_MUTATIONS.map((m) => m.name));
  const withoutFramework = productList.filter(
    (m) => !frameworkNames.has(m.name)
  );
  return mutationRegistry([...FRAMEWORK_MUTATIONS, ...withoutFramework]);
}
