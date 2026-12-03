export const RECOVERY_COPY_STATES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryCopyState = (typeof RECOVERY_COPY_STATES)[number];

/** Words shown for one recovery view. Failure always includes a next step. */
export type RecoveryCopy = {
  readonly state: RecoveryCopyState;
  readonly heading: string;
  readonly message: string;
  readonly nextStep: string | null;
};

const STATE_LIST: readonly string[] = RECOVERY_COPY_STATES;

const COPY: Record<RecoveryCopyState, RecoveryCopy> = {
  loading: {
    state: 'loading',
    heading: 'Loading',
    message: 'This is still loading.',
    nextStep: null,
  },
  empty: {
    state: 'empty',
    heading: 'Nothing here',
    message: 'There is nothing to show yet.',
    nextStep: null,
  },
  failure: {
    state: 'failure',
    heading: 'This did not load',
    message: 'This could not be loaded.',
    nextStep: 'Try again.',
  },
  success: {
    state: 'success',
    heading: 'Ready',
    message: 'This loaded.',
    nextStep: null,
  },
};

export function isRecoveryCopyState(value: string): value is RecoveryCopyState {
  return STATE_LIST.includes(value);
}

/** Picks the heading, message, and optional next step a person sees. */
export function recoveryCopy(state: string): RecoveryCopy {
  if (!isRecoveryCopyState(state)) {
    throw new Error(
      'recovery copy state is not loading, empty, failure, or success'
    );
  }
  return COPY[state];
}
