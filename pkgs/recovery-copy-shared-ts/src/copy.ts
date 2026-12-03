export const RECOVERY_STATES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryState = (typeof RECOVERY_STATES)[number];

/** Words a person reads for one recovery state. */
export type RecoveryCopy = {
  readonly state: RecoveryState;
  readonly title: string;
  readonly body: string;
};

export type RecoveryCopyRequest =
  | { readonly state: 'loading' }
  | { readonly state: 'empty' }
  | { readonly state: 'success' }
  | { readonly state: 'failure'; readonly next: string };

const LOADING: RecoveryCopy = {
  state: 'loading',
  title: 'Restoring your data',
  body: 'This can take a moment.',
};

const EMPTY: RecoveryCopy = {
  state: 'empty',
  title: 'Nothing to restore',
  body: 'A saved recovery copy will show up here.',
};

const SUCCESS: RecoveryCopy = {
  state: 'success',
  title: 'Your data is restored',
  body: 'You can keep playing.',
};

function failureCopy(next: string): RecoveryCopy {
  const action = next.trim();
  if (action.length === 0) {
    throw new Error(
      'Tiger: a recovery failure must say what the person can do next'
    );
  }
  return {
    state: 'failure',
    title: 'Restore did not finish',
    body: `Try this next: ${action}`,
  };
}

/** Pick the title and body a person sees for a recovery state. */
export function pickRecoveryCopy(request: RecoveryCopyRequest): RecoveryCopy {
  switch (request.state) {
    case 'loading':
      return LOADING;
    case 'empty':
      return EMPTY;
    case 'success':
      return SUCCESS;
    case 'failure':
      return failureCopy(request.next);
  }
}
