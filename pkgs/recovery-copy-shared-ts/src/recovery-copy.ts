export const RECOVERY_STATES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryState = (typeof RECOVERY_STATES)[number];

export type RecoveryCopy = {
  readonly state: RecoveryState;
  readonly title: string;
  readonly detail: string;
  /** Set only for failure: the next thing the person can do. */
  readonly next: string | null;
};

export type RecoveryCopyInput = {
  /** What is loading, missing, broken, or ready. A short noun phrase. */
  readonly subject: string;
  /** Required for failure. Sentence that says what to do next. */
  readonly next?: string | undefined;
};

function subjectPhrase(subject: string): string {
  const phrase = subject.trim();
  if (phrase.length === 0) {
    throw new Error('recovery copy needs a subject');
  }
  return phrase;
}

function failureNext(next: string | undefined): string {
  const step = next?.trim() ?? '';
  if (step.length === 0) {
    throw new Error('failure copy needs a next step');
  }
  return step;
}

function capitalize(phrase: string): string {
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

export function recoveryCopy(
  state: RecoveryState,
  input: RecoveryCopyInput
): RecoveryCopy {
  const subject = subjectPhrase(input.subject);
  if (state === 'loading') {
    return {
      state,
      title: `Loading ${subject}`,
      detail: 'This stays here until it finishes.',
      next: null,
    };
  }
  if (state === 'empty') {
    return {
      state,
      title: `No ${subject} yet`,
      detail: 'Nothing is here to show.',
      next: null,
    };
  }
  if (state === 'success') {
    return {
      state,
      title: `${capitalize(subject)} loaded`,
      detail: 'You can continue.',
      next: null,
    };
  }
  const next = failureNext(input.next);
  return {
    state: 'failure',
    title: `Could not load ${subject}`,
    detail: next,
    next,
  };
}
