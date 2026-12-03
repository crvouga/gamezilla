import { assert } from '@pkgs/assert-root-shared-ts/singleton';

export const RECOVERY_STATES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryState = (typeof RECOVERY_STATES)[number];

/** Words a person sees for one recovery state. */
export type RecoveryCopy = {
  readonly state: RecoveryState;
  readonly title: string;
  readonly detail: string;
  /**
   * What the person can do next. A failure always has one.
   * Other states leave it unset.
   */
  readonly next: string | null;
};

const COPY: Record<RecoveryState, Omit<RecoveryCopy, 'state'>> = {
  loading: {
    title: 'Loading',
    detail: 'This will only take a moment.',
    next: null,
  },
  empty: {
    title: 'Nothing here yet',
    detail: 'There is nothing to show.',
    next: null,
  },
  failure: {
    title: 'This did not finish',
    detail: 'Your work is still here.',
    next: 'Try again',
  },
  success: {
    title: 'Done',
    detail: 'That finished.',
    next: null,
  },
};

function isRecoveryState(value: string): value is RecoveryState {
  for (const state of RECOVERY_STATES) {
    if (state === value) return true;
  }
  return false;
}

/** Pick the words for one recovery state. */
export function recoveryCopy(state: RecoveryState): RecoveryCopy {
  assert.ok(
    isRecoveryState(state),
    'recovery state is loading, empty, failure, or success',
    { state }
  );
  const words = COPY[state];
  if (state === 'failure') {
    assert.nonEmptyString(
      words.next ?? '',
      'a failure tells the person what they can do next'
    );
  }
  return {
    state,
    title: words.title,
    detail: words.detail,
    next: words.next,
  };
}

/** The sentence a person reads, including the next step on a failure. */
export function recoveryWords(state: RecoveryState): string {
  const copy = recoveryCopy(state);
  if (copy.next === null) return `${copy.title}. ${copy.detail}`;
  return `${copy.title}. ${copy.detail} ${copy.next}.`;
}
