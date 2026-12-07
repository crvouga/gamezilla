import { type JSX, render } from '@solidjs/web';
import { onCleanup } from 'solid-js';

type LoadUiAgent = () => Promise<typeof import('@ui-sdk/solid/agent')>;
type DeferUiAgent = (load: LoadUiAgent) => { readonly load: LoadUiAgent };

const deferOnDemand: DeferUiAgent = (load) => ({ load });

export function registerUiAgentTools(): () => void {
  return startUiAgentTools(deferOnDemand);
}

function startUiAgentTools(deferredModule: DeferUiAgent): () => void {
  if (typeof document === 'undefined' || !('modelContext' in document))
    return () => undefined;
  const agent = deferredModule(() => import('@ui-sdk/solid/agent'));
  let disposed = false;
  let unregister: (() => void) | undefined;
  void agent.load().then(({ createAgent, registerTools }) => {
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
  host: HTMLElement,
  deferUiAgent: DeferUiAgent = deferOnDemand
): () => void {
  return render(() => {
    onCleanup(startUiAgentTools(deferUiAgent));
    return root();
  }, host);
}
