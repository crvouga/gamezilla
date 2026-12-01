import { uploadCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';

type OpenOperation = Pick<SyncEngine, 'openOperation'>;

export function settledSourceUpload(
  engine: OpenOperation,
  mutationId: string,
  sourceName: string
): Promise<void> {
  const watch = engine.openOperation(uploadCatalogueSource, { mutationId });
  return new Promise<void>((resolve, reject) => {
    const settle = (finish: () => void): void => {
      stop();
      finish();
    };
    const check = (): void => {
      const outcome = watch.getSnapshot();
      if (outcome === undefined || outcome === null) return;
      if (outcome.phase === 'succeeded') settle(resolve);
      else if (outcome.phase === 'rejected')
        settle(() => reject(new Error(outcome.message)));
      else if (outcome.phase === 'unresolved')
        settle(() =>
          reject(
            new Error(
              `The ${sourceName} could not be confirmed. Check for the saved file again.`
            )
          )
        );
    };
    const stop = watch.subscribe(check);
    check();
  });
}
