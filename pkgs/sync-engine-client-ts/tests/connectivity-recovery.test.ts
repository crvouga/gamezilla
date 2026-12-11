import { expect, test } from 'bun:test';
import { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { bindSyncConnectivity } from '../src/local-sync-engine-services';
import { createLocalSyncStatusStore } from '../src/local-sync-status';

test('backgrounding the app tells recovery observation to drop its in-flight timing', () => {
  const control = createControllableLifecycle();
  const events: string[] = [];
  const dispose = bindSyncConnectivity(
    control.lifecycle,
    createLocalSyncStatusStore(),
    (online) => events.push(online ? 'online' : 'offline'),
    () => events.push('backgrounded')
  );
  control.setForeground(false);
  control.setOnline(false);
  control.setOnline(true);
  control.setForeground(true);
  expect(events).toEqual(['backgrounded', 'offline', 'online']);
  dispose();
});
