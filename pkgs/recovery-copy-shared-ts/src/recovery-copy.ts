import { assert } from '@pkgs/assert-root-shared-ts/singleton';

export const RECOVERY_STATES = [
  'loading',
  'empty',
  'failure',
  'success',
] as const;

export type RecoveryState = (typeof RECOVERY_STATES)[number];

export type RecoveryCopyRequest = {
  readonly state: RecoveryState;
  /** Noun phrase the person recognizes, such as "saved games". */
  readonly subject: string;
  /**
   * What the person can do next. Required for failure.
   * Shown as the action label, and named in the failure body.
   */
  readonly next?: string | undefined;
};

export type RecoveryCopy = {
  readonly state: RecoveryState;
  readonly title: string;
  readonly body: string;
  readonly action: string | null;
};

function asSentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * Words a person sees while a screen loads, is empty, fails, or succeeds.
 * A failure always names the next step in both the body and the action.
 */
export function recoveryCopy(request: RecoveryCopyRequest): RecoveryCopy {
  const subject = request.subject.trim();
  assert.nonEmptyString(subject, 'recovery subject must be non-empty');
  const next = request.next?.trim() ?? '';

  switch (request.state) {
    case 'loading':
      return {
        state: 'loading',
        title: `Loading ${subject}`,
        body: `Still working on ${subject}.`,
        action: null,
      };
    case 'empty':
      return {
        state: 'empty',
        title: `No ${subject} yet`,
        body:
          next.length > 0
            ? asSentence(next)
            : `There are no ${subject} to show.`,
        action: next.length > 0 ? next : null,
      };
    case 'failure':
      assert.nonEmptyString(
        next,
        'failure copy must say what the person can do next'
      );
      return {
        state: 'failure',
        title: `Could not load ${subject}`,
        body: asSentence(next),
        action: next,
      };
    case 'success':
      return {
        state: 'success',
        title: 'All set',
        body: next.length > 0 ? asSentence(next) : `${subject} is ready.`,
        action: next.length > 0 ? next : null,
      };
    default: {
      const unreachable: never = request.state;
      return unreachable;
    }
  }
}
