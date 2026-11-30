import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import { type Accessor, createEffect } from 'solid-js';

export function useRoomResumeLiveness(
  transport: Accessor<ClientTransport | null>
): void {
  createEffect(transport, (current) => {
    if (current === null) return;
    const probe = current.probeLiveness?.bind(current);
    if (probe === undefined) return;
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') probe();
    };
    const onFocus = (): void => {
      probe();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  });
}
