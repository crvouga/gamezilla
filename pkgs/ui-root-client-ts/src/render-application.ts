import { type JSX, render } from '@solidjs/web';
import { onCleanup } from 'solid-js';

export function registerUiAgentTools(): () => void {
  if (typeof document === 'undefined' || !('modelContext' in document))
    return () => undefined;
  let disposed = false;
  let unregister: (() => void) | undefined;
  void import('@ui-sdk/solid/agent').then(({ createAgent, registerTools }) => {
    if (!disposed)
      unregister = registerTools(createAgent(), {
        allow: (step) => !step.confirm,
      });
  });
  return () => {
    disposed = true;
    unregister?.();
  };
}

export function renderApplication(
  root: () => JSX.Element,
  host: HTMLElement
): () => void {
  return render(() => {
    onCleanup(registerUiAgentTools());
    return root();
  }, host);
}
