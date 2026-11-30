import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';

export function createLlmInMemoryKv(): Kv {
  return new KvImplInMemory();
}
