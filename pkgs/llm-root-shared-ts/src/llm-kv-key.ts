import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';

export function llmKvKey(providerId: string, hash: string): Keyword {
  const local = `${providerId}-${hash}`;
  return asKeyword(`llm.response-kv2/${local}`);
}
