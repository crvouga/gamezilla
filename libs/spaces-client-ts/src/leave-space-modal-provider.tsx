import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { JSX } from '@solidjs/web';
import { createContext, createSignal, Show, useContext } from 'solid-js';
import { useLeaveSpace } from './use-leave-space';
import { useSpaceCan } from './use-space-can';
import { useSpaceCardData } from './use-space-card-data';

const LeaveSpaceConfirmModal = deferredComponent(
  () => import('./leave-space-confirm-modal'),
  'LeaveSpaceConfirmModal',
  { fallback: () => null }
);

export function prefetchLeaveSpaceConfirmModal(): Promise<unknown> {
  return LeaveSpaceConfirmModal.preload();
}

export type RequestLeaveSpaceOptions = {
  onSuccess?: () => void;
};

type PendingLeave = {
  spaceId: string;
  onSuccess?: (() => void) | undefined;
};

export type LeaveSpaceModals = {
  requestLeaveSpace: (
    spaceId: string,
    options?: RequestLeaveSpaceOptions
  ) => void;
};

const Ctx = createContext<LeaveSpaceModals | null>(null);

/**
 * Owns leave-space confirm modals at app scope so they stay mounted through
 * loading → success even when the space drops out of the user's active list.
 * Host leave stops the space (I4) — confirm copy matches End when still host.
 */
export function LeaveSpaceModalProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const [pending, setPending] = createSignal<PendingLeave | null>(null);
  const leaveSpace = useLeaveSpace();
  const spaceId = () => pending()?.spaceId ?? '';
  const canStopSpace = useSpaceCan(spaceId, PERMISSION.spacesStop);
  const space = useSpaceCardData(spaceId);

  const requestLeaveSpace = (
    nextSpaceId: string,
    options?: RequestLeaveSpaceOptions
  ): void => {
    const onSuccess = options?.onSuccess;
    setPending(() =>
      onSuccess === undefined
        ? { spaceId: nextSpaceId }
        : { spaceId: nextSpaceId, onSuccess }
    );
  };

  const modals: LeaveSpaceModals = { requestLeaveSpace };

  return (
    <Ctx value={modals}>
      {props.children}
      <Show when={pending() !== null}>
        <LeaveSpaceConfirmModal
          visible={pending() !== null}
          onClose={() => setPending(() => null)}
          operation={() => leaveSpace(spaceId())}
          asHost={canStopSpace()}
          spaceName={space().title || undefined}
          onSuccess={() => pending()?.onSuccess?.()}
        />
      </Show>
    </Ctx>
  );
}

export function useRequestLeaveSpace(): LeaveSpaceModals['requestLeaveSpace'] {
  const v = useContext(Ctx);
  if (v === null) {
    throw new Error(
      'useRequestLeaveSpace: LeaveSpaceModalProvider missing — wrap with AppProviders'
    );
  }
  return v.requestLeaveSpace;
}
