/** @jsxImportSource @solidjs/web */
import { useClientConfig } from '@libs/app-config-client-ts/use-client-config';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo } from 'solid-js';

/**
 * Live push needs the synced live-update URL, which a fresh install / account DB
 * does not have when its engine connects. Attach push once it hydrates.
 */
export function AppClientConfig(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const engine = useSyncEngine();
  const { config } = useClientConfig();
  const pubsubUrl = createMemo(() => config().pubsub_url?.trim() ?? '');
  createEffect(
    () => pubsubUrl().length > 0,
    (hydrated) => {
      if (hydrated) engine.ensurePush();
    }
  );
  return <>{props.children}</>;
}
