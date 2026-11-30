import { spaceByLink } from '@libs/spaces-shared-ts/space-by-link-query';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createEffect, createSignal } from 'solid-js';

export function useSpaceByLink(spaceId: Accessor<string>): Accessor<boolean> {
  const sync = useSyncEngineInstance();
  const [answered, setAnswered] = createSignal(() => {
    spaceId();
    return false;
  });
  createEffect(spaceId, (id) => {
    if (id.length === 0) return;
    const handle = sync.subscribeQueries([
      { name: spaceByLink.name, params: { spaceId: id } },
    ]);
    let live = true;
    void handle.ready.then((ready) => {
      if (live && ready) setAnswered(true);
    });
    return () => {
      live = false;
      handle.unsubscribe();
    };
  });
  return answered;
}
