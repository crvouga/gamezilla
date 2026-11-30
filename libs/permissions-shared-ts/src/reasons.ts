import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import type { DenialReason } from '@pkgs/permissions-shared-ts/policy';

export type ReasonWords = Readonly<Partial<Record<DenialReason, string>>>;

export const ACCESS_REASONS: ReasonWords = {
  requires_account: 'needs an account',
  not_granted: 'not offered',
};

export const HOSTING_LIMIT_REASONS: ReasonWords = {
  limit_reached: 'hosting limit reached',
};

export const DAILY_PUZZLE_LIMIT_REASONS: ReasonWords = {
  quota_exhausted: 'daily puzzle limit reached',
};

export const DAILY_MATCHED_GAME_LIMIT_REASONS: ReasonWords = {
  quota_exhausted: 'daily matched game limit reached',
};

export type TableAnswer = {
  readonly answer: 'yes' | 'no';
  readonly reason: string;
};

export function tableAnswer(
  decision: Decision,
  words: ReasonWords
): TableAnswer {
  if (decision.allowed) return { answer: 'yes', reason: 'none' };
  const code = decision.reason ?? 'not_granted';
  return { answer: 'no', reason: words[code] ?? `unmapped: ${code}` };
}

export function answerOnly(decision: Decision): {
  readonly answer: 'yes' | 'no';
} {
  return { answer: decision.allowed ? 'yes' : 'no' };
}
