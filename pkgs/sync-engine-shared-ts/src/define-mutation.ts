import type { Mutation } from './mutations-types';

export function defineMutation<A>(m: Mutation<A>): Mutation<A> {
  return m;
}
