import { createCounter } from './process-state';

const epochs = createCounter();

export function createHarnessClientNamespaces(): {
  readonly namespace: (id: string) => string;
  readonly bump: () => void;
} {
  let epoch = epochs.next();
  return {
    namespace: (id) => `harness_client_${id}_e${epoch}`,
    bump: () => {
      epoch = epochs.next();
    },
  };
}
