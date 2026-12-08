import { createCounter } from './process-state';

const epochs = createCounter();

export function createHarnessClientNamespaces(): {
  readonly namespace: (id: string) => string;
  readonly bump: (id?: string) => void;
} {
  let baseEpoch = epochs.next();
  const actorEpochs = new Map<string, number>();
  return {
    namespace: (id) =>
      `harness_client_${id}_e${actorEpochs.get(id) ?? baseEpoch}`,
    bump: (id) => {
      if (id === undefined) {
        baseEpoch = epochs.next();
        actorEpochs.clear();
        return;
      }
      actorEpochs.set(id, epochs.next());
    },
  };
}
