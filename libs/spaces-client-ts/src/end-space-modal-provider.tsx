import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { JSX } from '@solidjs/web';
import { createContext, createSignal, Show, useContext } from 'solid-js';

import { useEndSpace } from './use-end-space';
import { useSpaceCardData } from './use-space-card-data';

const EndSpaceConfirmModal = deferredComponent(
  () => import('./end-space-confirm-modal'),
  'EndSpaceConfirmModal',
  { fallback: () => null }
);

export function prefetchEndSpaceConfirmModal(): Promise<unknown> {
  return EndSpaceConfirmModal.preload();
}

export type RequestEndSpaceOptions = {
  onSuccess?: () => void;
};

type PendingEnd = {
  spaceId: string;
  onSuccess?: (() => void) | undefined;
};

export type EndSpaceModals = {
  requestEndSpace: (spaceId: string, options?: RequestEndSpaceOptions) => void;
};

const Ctx = createContext<EndSpaceModals | null>(null);

/**
 * Owns the end-space confirm modal at app scope so it stays mounted through
 * loading → success even when the space drops out of the user's active list.
 */
export function EndSpaceModalProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const [pending, setPending] = createSignal<PendingEnd | null>(null);
  const endSpace = useEndSpace();
  const space = useSpaceCardData(() => pending()?.spaceId ?? '');

  const requestEndSpace = (
    spaceId: string,
    options?: RequestEndSpaceOptions
  ): void => {
    const onSuccess = options?.onSuccess;
    setPending(() =>
      onSuccess === undefined ? { spaceId } : { spaceId, onSuccess }
    );
  };

  const modals: EndSpaceModals = { requestEndSpace };

  return (
    <Ctx value={modals}>
      {props.children}
      <Show when={pending() !== null}>
        <EndSpaceConfirmModal
          visible={pending() !== null}
          onClose={() => setPending(() => null)}
          operation={() => endSpace(pending()?.spaceId ?? '')}
          spaceName={space().title || undefined}
          onSuccess={() => pending()?.onSuccess?.()}
        />
      </Show>
    </Ctx>
  );
}

export function useRequestEndSpace(): EndSpaceModals['requestEndSpace'] {
  const v = useContext(Ctx);
  if (v === null) {
    throw new Error(
      'useRequestEndSpace: EndSpaceModalProvider missing — wrap with AppProviders'
    );
  }
  return v.requestEndSpace;
}
