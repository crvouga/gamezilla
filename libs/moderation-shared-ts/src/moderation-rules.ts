import { Lru } from '@pkgs/moderation-shared-ts/lru';

import type { AppModeration, TeamRule } from './policy';
import { createAppModeration, SHIPPED_TEAM_RULES, teamRuleKey } from './policy';

export type ModerationRules = {
  readonly current: () => AppModeration;
  readonly at: (atMs: number) => AppModeration;
  readonly subscribe: (listener: () => void) => () => void;
};

export type TeamRuleSource = {
  readonly rules: () => readonly TeamRule[];
  readonly subscribe: (listener: () => void) => () => void;
};

const MODERATIONS_KEPT = 16;

function ruleSetKey(rules: readonly TeamRule[]): string {
  return rules
    .map((rule) => `${rule.kind}\u0000${teamRuleKey(rule.name)}`)
    .sort()
    .join('\u0001');
}

export function moderationRulesOver(source: TeamRuleSource): ModerationRules {
  const moderations = new Lru<AppModeration>(MODERATIONS_KEPT);
  const forRules = (rules: readonly TeamRule[]): AppModeration => {
    const key = ruleSetKey(rules);
    const cached = moderations.get(key);
    if (cached !== undefined) return cached;
    const moderation = createAppModeration(rules);
    moderations.set(key, moderation);
    return moderation;
  };
  return {
    current: () => forRules(source.rules()),
    at: (atMs) =>
      forRules(source.rules().filter((rule) => rule.sinceMs <= atMs)),
    subscribe: source.subscribe,
  };
}

export function shippedModerationRules(): ModerationRules {
  return moderationRulesOver({
    rules: () => SHIPPED_TEAM_RULES,
    subscribe: () => () => undefined,
  });
}
