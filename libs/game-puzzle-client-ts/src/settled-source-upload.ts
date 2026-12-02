import { uploadCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import type { useMutationOutcome } from '@pkgs/sync-engine-client-ts/create-query';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';

export type SourceUploadOutcome = NonNullable<
  ReturnType<
    ReturnType<typeof useMutationOutcome<typeof uploadCatalogueSource>>
  >
>;

export type UploadEngine = {
  readonly openOperation: (
    def: typeof uploadCatalogueSource,
    selection: { readonly mutationId: string }
  ) => {
    readonly getSnapshot: () => SourceUploadOutcome | null | undefined;
    readonly subscribe: (listener: () => void) => () => void;
  };
  readonly cancelUnacceptedMutation: SyncEngine['cancelUnacceptedMutation'];
};

export type SourceUploadWatch = {
  readonly signal: AbortSignal;
  readonly onOutcome: (outcome: SourceUploadOutcome) => void;
};

const STOPPED_MESSAGE =
  'Saving stopped. Any complete saved file remains available.';

export function savingStopped(signal: AbortSignal): Error {
  const { reason } = signal;
  return reason instanceof Error && reason.name !== 'AbortError'
    ? reason
    : new Error(STOPPED_MESSAGE);
}

export function settledSourceUpload(
  engine: UploadEngine,
  mutationId: string,
  sourceName: string,
  watching: SourceUploadWatch
): Promise<void> {
  const watch = engine.openOperation(uploadCatalogueSource, { mutationId });
  const { signal } = watching;
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const listening = new AbortController();
    const finish = (settle: () => void): void => {
      if (settled) return;
      settled = true;
      stop();
      listening.abort();
      settle();
    };
    const withdraw = (reason: Error): void =>
      finish(() => {
        void engine
          .cancelUnacceptedMutation(mutationId)
          .then(() => reject(reason), reject);
      });
    const onAbort = (): void => withdraw(savingStopped(signal));
    const check = (): void => {
      const outcome = watch.getSnapshot();
      if (outcome === undefined || outcome === null) return;
      watching.onOutcome(outcome);
      if (outcome.phase === 'succeeded') finish(resolve);
      else if (outcome.phase === 'rejected')
        finish(() => reject(new Error(outcome.message)));
      else if (outcome.phase === 'unresolved')
        finish(() =>
          reject(
            new Error(
              `The ${sourceName} could not be confirmed. Check for the saved file again.`
            )
          )
        );
      else if (outcome.phase === 'queued' && outcome.upload?.interrupted)
        withdraw(
          new Error(
            `The ${sourceName} could not be saved. Check your connection and try again.`
          )
        );
    };
    const stop = watch.subscribe(check);
    signal.addEventListener('abort', onAbort, {
      once: true,
      signal: listening.signal,
    });
    if (signal.aborted) onAbort();
    else check();
  });
}
