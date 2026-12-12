import type { StaticModerationCheck } from '@pkgs/moderation-shared-ts/check';
import {
  defineStaticCheck,
  predicateCheck,
} from '@pkgs/moderation-shared-ts/check';
import { linkCheck } from '@pkgs/moderation-shared-ts/link-check';
import type { Moderator } from '@pkgs/moderation-shared-ts/moderator';
import { createModerator } from '@pkgs/moderation-shared-ts/moderator';
import { obscenityCheck } from '@pkgs/moderation-shared-ts/obscenity-check';
import { defineModerationPolicy } from '@pkgs/moderation-shared-ts/policy';
import { unicodeSafetyCheck } from '@pkgs/moderation-shared-ts/unicode-safety-check';
import { containsBlockedTerm } from '@pkgs/word-filter-shared-ts/match';

import { moderationAlias } from './alias';
import { reservedNameCheck } from './reserved-name-check';

const unicodeSafety = unicodeSafetyCheck({ id: 'unicode.safety', version: 1 });

const inHouseBlocklist = predicateCheck({
  id: 'profanity.blocklist',
  version: 1,
  code: 'profanity',
  matches: containsBlockedTerm,
});

const englishProfanity = obscenityCheck({
  id: 'profanity.obscenity',
  version: 1,
});

const links = linkCheck({ id: 'spam.link', version: 1 });

const unicodeSafetyByLine = defineStaticCheck({
  id: 'unicode.safety-multiline',
  version: 1,
  inspect: (text) => unicodeSafety.inspect(text.replace(/[\t\n\r]+/g, ' ')),
});

export type ContentKind =
  | 'username'
  | 'spaceTitle'
  | 'puzzleTitle'
  | 'puzzleDescription'
  | 'placeName';

export type TeamRule = {
  readonly kind: ContentKind;
  readonly name: string;
  readonly sinceMs: number;
};

export const SHIPPED_TEAM_RULES: readonly TeamRule[] = [];

export function teamRuleKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function teamRulesCheck(
  rules: readonly TeamRule[],
  kind: ContentKind
): StaticModerationCheck {
  const names = new Set(
    rules.filter((rule) => rule.kind === kind).map((r) => teamRuleKey(r.name))
  );
  return predicateCheck({
    id: 'team.no-longer-allowed',
    version: 1,
    code: 'no_longer_allowed',
    matches: (text) => names.has(teamRuleKey(text)),
  });
}

export function moderationPolicy(rules: readonly TeamRule[]) {
  return defineModerationPolicy<ContentKind>({
    username: {
      checks: [
        unicodeSafety,
        inHouseBlocklist,
        englishProfanity,
        reservedNameCheck,
        teamRulesCheck(rules, 'username'),
      ],
      mask: { kind: 'alias', alias: (subject) => moderationAlias(subject.id) },
    },
    spaceTitle: {
      checks: [
        unicodeSafety,
        links,
        inHouseBlocklist,
        englishProfanity,
        teamRulesCheck(rules, 'spaceTitle'),
      ],
      mask: { kind: 'hide' },
    },
    puzzleTitle: {
      checks: [
        unicodeSafety,
        links,
        inHouseBlocklist,
        englishProfanity,
        teamRulesCheck(rules, 'puzzleTitle'),
      ],
      mask: { kind: 'hide' },
    },
    placeName: {
      checks: [
        unicodeSafety,
        links,
        inHouseBlocklist,
        englishProfanity,
        teamRulesCheck(rules, 'placeName'),
      ],
      mask: { kind: 'hide' },
    },
    puzzleDescription: {
      checks: [
        unicodeSafetyByLine,
        links,
        inHouseBlocklist,
        englishProfanity,
        teamRulesCheck(rules, 'puzzleDescription'),
      ],
      mask: { kind: 'hide' },
    },
  });
}

export type AppModeration = Moderator<ContentKind>;

export function createAppModeration(rules: readonly TeamRule[]): AppModeration {
  return createModerator(moderationPolicy(rules));
}
