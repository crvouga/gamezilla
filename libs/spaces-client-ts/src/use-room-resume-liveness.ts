import { useAppLifecycle } from '@pkgs/device-client-ts/solid';
import { onAppResume } from '@pkgs/device-shared-ts/web-app-lifecycle';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { type Accessor, createEffect } from 'solid-js';

export function useRoomResumeLiveness(
  transport: Accessor<ClientTransport | null>
): void {
  const lifecycle = useAppLifecycle();
  createEffect(transport, (current) => {
    if (current === null) return;
    const probe = current.probeLiveness?.bind(current);
    if (probe === undefined) return;
    return onAppResume(lifecycle, probe);
  });
}
