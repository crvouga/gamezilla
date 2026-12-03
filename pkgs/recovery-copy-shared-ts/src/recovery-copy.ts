export const RECOVERY_STATES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryState = (typeof RECOVERY_STATES)[number];

type SeenCopy = {
  readonly state: RecoveryState;
  readonly title: string;
  readonly body: string;
};

export type RecoveryCopy =
  | (SeenCopy & {
      readonly state: 'loading' | 'empty' | 'success';
    })
  | (SeenCopy & {
      readonly state: 'failure';
      readonly next: string;
    });

const COPY = {
  loading: {
    state: 'loading',
    title: 'Restoring your data',
    body: 'This can take a moment.',
  },
  empty: {
    state: 'empty',
    title: 'Nothing to restore',
    body: 'There is no saved copy to bring back.',
  },
  failure: {
    state: 'failure',
    title: 'Restore did not finish',
    body: 'Your saved copy is still there.',
    next: 'Check your connection, then try again.',
  },
  success: {
    state: 'success',
    title: 'Your data is back',
    body: 'You can keep going.',
  },
} as const satisfies Record<RecoveryState, RecoveryCopy>;

export function recoveryCopy(state: RecoveryState): RecoveryCopy {
  return COPY[state];
}
