export type RecoveryState = 'loading' | 'empty' | 'failure' | 'success';

export type RecoveryCopyInput =
  | { readonly state: 'loading' }
  | { readonly state: 'empty' }
  | { readonly state: 'success' }
  | { readonly state: 'failure'; readonly next: string };

export type RecoveryCopy = {
  readonly state: RecoveryState;
  readonly title: string;
  readonly message: string;
};

const SETTLED: Record<
  Exclude<RecoveryState, 'failure'>,
  { readonly title: string; readonly message: string }
> = {
  loading: {
    title: 'Loading',
    message: 'This is still loading.',
  },
  empty: {
    title: 'Nothing here',
    message: 'There is nothing to show yet.',
  },
  success: {
    title: 'Done',
    message: 'That finished.',
  },
};

export function recoveryCopy(input: RecoveryCopyInput): RecoveryCopy {
  if (input.state === 'failure') return failureCopy(input.next);
  const words = SETTLED[input.state];
  return { state: input.state, title: words.title, message: words.message };
}

function failureCopy(next: string): RecoveryCopy {
  const step = next.trim();
  if (step.length === 0) {
    throw new Error('Failure copy needs a next step the person can take');
  }
  return {
    state: 'failure',
    title: 'That did not work',
    message: `That did not work. ${step}`,
  };
}
