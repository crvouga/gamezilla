import type {
  ContentRules,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';

import type { ContentKind } from './policy';

export function contentRulesIn(env: MutationEnv): ContentRules {
  if (env.contentRules === undefined) {
    throw new Error(
      'moderation: this mutation host supplies no content rules (MutationEnv.contentRules)'
    );
  }
  return env.contentRules;
}

export function allowedInMutation(
  env: MutationEnv,
  kind: ContentKind,
  text: string
): boolean {
  return contentRulesIn(env).checkWrite(kind, text).allowed;
}
