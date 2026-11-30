import type { ModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { moderationRulesOver } from '@libs/moderation-shared-ts/moderation-rules';
import type { ContentKind, TeamRule } from '@libs/moderation-shared-ts/policy';
import {
  SHIPPED_TEAM_RULES,
  teamRuleKey,
} from '@libs/moderation-shared-ts/policy';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { deviceTeamRules } from './device-team-rules';

export type HarnessTeamRules = {
  readonly moderation: ModerationRules;
  forDevice(args: {
    readonly reachable: () => boolean;
    readonly subscribeReachability: (listener: () => void) => () => void;
  }): ModerationRules;
  dispose(): void;
  stopAllowing(kind: ContentKind, name: string): void;
  startAllowing(kind: ContentKind, name: string): void;
};

export function createHarnessTeamRules(clock: Clock): HarnessTeamRules {
  let rules: readonly TeamRule[] = SHIPPED_TEAM_RULES;
  const listeners = new Set<() => void>();
  const devices = new Set<() => void>();
  const announce = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const same = (rule: TeamRule, kind: ContentKind, name: string): boolean =>
    rule.kind === kind && teamRuleKey(rule.name) === teamRuleKey(name);
  const source = {
    rules: () => rules,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    moderation: moderationRulesOver(source),
    forDevice(args) {
      const device = deviceTeamRules({ ...args, source });
      devices.add(device.dispose);
      return device.moderation;
    },
    dispose() {
      for (const stop of devices) stop();
      devices.clear();
    },
    stopAllowing(kind, name) {
      if (rules.some((rule) => same(rule, kind, name))) return;
      rules = [...rules, { kind, name, sinceMs: clock.now() }];
      announce();
    },
    startAllowing(kind, name) {
      const kept = rules.filter((rule) => !same(rule, kind, name));
      if (kept.length === rules.length) return;
      rules = kept;
      announce();
    },
  };
}
