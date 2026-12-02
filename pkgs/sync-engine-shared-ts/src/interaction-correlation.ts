export type InteractionOutcome = 'mutation' | 'request';

type PendingInteraction = {
  readonly traceparent: string;
  readonly markOutcome: (outcome: InteractionOutcome) => void;
};

type InteractionRequestRunner = <T>(traceparent: string, run: () => T) => T;

type MutationCorrelationIdentity = {
  readonly sessionId: string;
  readonly buildSha: string;
};

export type InteractionCorrelation = {
  readonly setMutationCorrelationIdentity: (
    sessionId: string,
    buildSha: string
  ) => void;
  readonly mutationCorrelationIdentity: () => MutationCorrelationIdentity | null;
  readonly setPendingInteractionCorrelation: (
    interaction: PendingInteraction
  ) => void;
  readonly clearPendingInteractionCorrelation: (traceparent: string) => void;
  readonly mutationOriginTraceparent: () => string | undefined;
  readonly pendingInteractionRequestTraceparent: () => string | undefined;
  readonly setInteractionRequestRunner: (
    runner: InteractionRequestRunner | null
  ) => void;
  readonly runInInteractionRequestContext: <T>(
    traceparent: string,
    run: () => T
  ) => T;
};

export function createInteractionCorrelation(): InteractionCorrelation {
  let pending: PendingInteraction | null = null;
  let requestRunner: InteractionRequestRunner | null = null;
  let mutationIdentity: MutationCorrelationIdentity | null = null;

  return {
    setMutationCorrelationIdentity(sessionId, buildSha) {
      mutationIdentity = { sessionId, buildSha };
    },
    mutationCorrelationIdentity: () => mutationIdentity,
    setPendingInteractionCorrelation(interaction) {
      pending = interaction;
    },
    clearPendingInteractionCorrelation(traceparent) {
      if (pending?.traceparent === traceparent) pending = null;
    },
    mutationOriginTraceparent() {
      const current = pending;
      if (current === null) return undefined;
      current.markOutcome('mutation');
      return current.traceparent;
    },
    pendingInteractionRequestTraceparent() {
      pending?.markOutcome('request');
      return pending?.traceparent;
    },
    setInteractionRequestRunner(runner) {
      requestRunner = runner;
    },
    runInInteractionRequestContext(traceparent, run) {
      return requestRunner === null ? run() : requestRunner(traceparent, run);
    },
  };
}

const correlation = createInteractionCorrelation();

export const setMutationCorrelationIdentity =
  correlation.setMutationCorrelationIdentity;
export const mutationCorrelationIdentity =
  correlation.mutationCorrelationIdentity;
export const setPendingInteractionCorrelation =
  correlation.setPendingInteractionCorrelation;
export const clearPendingInteractionCorrelation =
  correlation.clearPendingInteractionCorrelation;
export const mutationOriginTraceparent = correlation.mutationOriginTraceparent;
export const pendingInteractionRequestTraceparent =
  correlation.pendingInteractionRequestTraceparent;
export const setInteractionRequestRunner =
  correlation.setInteractionRequestRunner;
export const runInInteractionRequestContext =
  correlation.runInInteractionRequestContext;
