import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { JSX } from '@solidjs/web';
import { createContext, createSignal, Show, useContext } from 'solid-js';
import { useSpaceCardData } from './use-space-card-data';
import { useStopSpace } from './use-stop-space';

const StopSpaceConfirmModal = deferredComponent(
  () => import('./stop-space-confirm-modal'),
  'StopSpaceConfirmModal',
  { fallback: () => null }
);

export function prefetchStopSpaceConfirmModal(): Promise<unknown> {
  return StopSpaceConfirmModal.preload();
}

export type RequestStopSpaceOptions = {
  onSuccess?: () => void;
};

type PendingStop = {
  spaceId: string;
  onSuccess?: (() => void) | undefined;
};

export type StopSpaceModals = {
  requestStopSpace: (
    spaceId: string,
    options?: RequestStopSpaceOptions
  ) => void;
};

const Ctx = createContext<StopSpaceModals | null>(null);

/**
 * Owns the end-space confirm modal at app scope so it stays mounted through
 * loading → success even when the space drops out of the user's active list.
 */
export function StopSpaceModalProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const [pending, setPending] = createSignal<PendingStop | null>(null);
  const stopSpace = useStopSpace();
  const space = useSpaceCardData(() => pending()?.spaceId ?? '');

  const requestStopSpace = (
    spaceId: string,
    options?: RequestStopSpaceOptions
  ): void => {
    const onSuccess = options?.onSuccess;
    setPending(() =>
      onSuccess === undefined ? { spaceId } : { spaceId, onSuccess }
    );
  };

  const modals: StopSpaceModals = { requestStopSpace };

  return (
    <Ctx value={modals}>
      {props.children}
      <Show when={pending() !== null}>
        <StopSpaceConfirmModal
          visible={pending() !== null}
          onClose={() => setPending(() => null)}
          operation={() => stopSpace(pending()?.spaceId ?? '')}
          spaceName={space().title || undefined}
          onSuccess={() => pending()?.onSuccess?.()}
        />
      </Show>
    </Ctx>
  );
}

export function useRequestStopSpace(): StopSpaceModals['requestStopSpace'] {
  const v = useContext(Ctx);
  if (v === null) {
    throw new Error(
      'useRequestStopSpace: StopSpaceModalProvider missing — wrap with AppProviders'
    );
  }
  return v.requestStopSpace;
}
