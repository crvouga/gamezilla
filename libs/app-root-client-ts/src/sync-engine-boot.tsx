import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import { BootLoadingShell } from './boot-loading-shell';
import { IdentityBootPending } from './identity-boot-pending';
import { useLocalIdentity } from './identity-context';
import ReadyEngineTree from './sync-engine-ready-tree';
import { useSyncEngineBootViews } from './use-sync-engine-boot-views';

const LocalDatabaseBootErrorScreen = deferredComponent(
  () => import('./boot-error-screen'),
  'LocalDatabaseBootErrorScreen'
);

function SyncEngineBootWithUser(props: {
  readonly userId: string;
  readonly deviceId: string;
  readonly children: JSX.Element;
}): JSX.Element {
  const views = useSyncEngineBootViews({
    userId: () => props.userId,
  });

  return (
    <Switch fallback={<BootLoadingShell />}>
      <Match when={views.bootError()} keyed>
        {(error) => <LocalDatabaseBootErrorScreen error={error} />}
      </Match>
      <Match when={views.stuckError()} keyed>
        {(error) => <LocalDatabaseBootErrorScreen error={error} />}
      </Match>
      <Match when={views.ready()} keyed>
        {(value) => (
          <ReadyEngineTree
            ready={value}
            userId={props.userId}
            deviceId={props.deviceId}
            paintReady={() => views.ready() === value}
          >
            {props.children}
          </ReadyEngineTree>
        )}
      </Match>
    </Switch>
  );
}

export function SyncEngineBoot(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const identity = useLocalIdentity();
  const bound = createMemo(() => {
    const userId = identity.userId();
    const deviceId = identity.deviceId();
    return userId !== null && deviceId !== null ? { userId, deviceId } : null;
  });
  return (
    <Show when={bound()} fallback={<IdentityBootPending />} keyed>
      {(ids) => (
        <SyncEngineBootWithUser userId={ids.userId} deviceId={ids.deviceId}>
          {props.children}
        </SyncEngineBootWithUser>
      )}
    </Show>
  );
}
