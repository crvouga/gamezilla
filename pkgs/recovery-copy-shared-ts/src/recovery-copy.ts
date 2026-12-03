export const RECOVERY_STATES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryState = (typeof RECOVERY_STATES)[number];

type RecoveryWords = {
  readonly title: string;
  readonly body: string;
};

export type RecoveryCopy =
  | (RecoveryWords & { readonly state: 'loading' })
  | (RecoveryWords & { readonly state: 'empty' })
  | (RecoveryWords & { readonly state: 'failure'; readonly next: string })
  | (RecoveryWords & { readonly state: 'success' });

const COPY = {
  loading: {
    state: 'loading',
    title: 'Restoring saved data',
    body: 'This stays on this device while it finishes.',
  },
  empty: {
    state: 'empty',
    title: 'Nothing saved to restore',
    body: 'There is no saved data on this device yet.',
  },
  failure: {
    state: 'failure',
    title: 'Saved data could not be restored',
    body: 'What is already on this device is unchanged.',
    next: 'Try again. If it still fails, go back to Spaces.',
  },
  success: {
    state: 'success',
    title: 'Saved data is restored',
    body: 'You can continue where you left off.',
  },
} as const satisfies Record<RecoveryState, RecoveryCopy>;

export function recoveryCopy(state: RecoveryState): RecoveryCopy {
  return COPY[state];
}
