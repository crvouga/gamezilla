export const RECOVERY_PHASES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryPhase = (typeof RECOVERY_PHASES)[number];

/** Words a person sees while recovery is in one phase. */
export type RecoveryCopy = {
  readonly phase: RecoveryPhase;
  readonly title: string;
  readonly detail: string;
  /** What the person can do next. Null when there is nothing to do. */
  readonly next: string | null;
};

export type RecoveryCopyInput = {
  readonly phase: RecoveryPhase;
  readonly subject: string;
};

type Phrase = {
  readonly title: (subject: string) => string;
  readonly detail: string;
  readonly next: string | null;
};

const PHRASES: Record<RecoveryPhase, Phrase> = {
  loading: {
    title: (subject) => `Loading ${subject}`,
    detail: 'Wait while this finishes.',
    next: null,
  },
  empty: {
    title: (subject) => `Nothing saved for ${subject}`,
    detail: 'When something is saved, it shows up here.',
    next: null,
  },
  failure: {
    title: (subject) => `Could not recover ${subject}`,
    detail: 'Try again. If it still fails, check your connection.',
    next: 'Try again',
  },
  success: {
    title: (subject) => `Recovered ${subject}`,
    detail: 'You can continue.',
    next: null,
  },
};

function subjectOf(subject: string): string {
  const trimmed = subject.trim();
  if (trimmed.length === 0) {
    throw new Error('recovery copy needs a subject');
  }
  return trimmed;
}

export function recoveryCopy(input: RecoveryCopyInput): RecoveryCopy {
  const subject = subjectOf(input.subject);
  const phrase = PHRASES[input.phase];
  return {
    phase: input.phase,
    title: phrase.title(subject),
    detail: phrase.detail,
    next: phrase.next,
  };
}
