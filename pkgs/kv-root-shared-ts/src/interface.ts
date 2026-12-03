import type { AttributeState } from '@pkgs/attribute-shared-ts/attribute';
import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';

export type KvRecord = AttributeState;

export interface Kv {
  get(key: Keyword): Promise<KvRecord | null>;

  put(key: Keyword, value: KvRecord): Promise<void>;

  zap(key: Keyword): Promise<void>;

  tx<T>(fn: (tx: Kv) => Promise<T>): Promise<T>;
}
