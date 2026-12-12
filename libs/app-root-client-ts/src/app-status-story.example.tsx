import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';
import type { JSX } from '@solidjs/web';
import type { ConnectionCause } from './connection-cause';
import { ConnectionStatusIndicator } from './connection-notice';
import type { OfflineNetworkController } from './offline-network-controller';
import { OfflinePreferenceProvider } from './offline-preference';
import { WorkOfflineStatus } from './work-offline-status';

const DEVICE_OFFLINE_CONNECTIONS: readonly unknown[] = [
  'offline',
  'needed',
  'offline-local',
];

function argOf(args: unknown, name: string): unknown {
  return typeof args === 'object' && args !== null
    ? Reflect.get(args, name)
    : undefined;
}

export function storyConnectionCause(args: unknown): ConnectionCause {
  const offline =
    argOf(args, 'online') === false ||
    argOf(args, 'offline') === true ||
    argOf(args, 'connectivity') === 'offline' ||
    DEVICE_OFFLINE_CONNECTIONS.includes(argOf(args, 'connection'));
  return offline ? 'deviceOffline' : 'connected';
}

const MENU_STATUS: Readonly<Record<ConnectionCause, StatusDotStatus>> = {
  connected: 'online',
  checking: 'pending',
  workingOffline: 'offline',
  deviceOffline: 'offline',
  unreachable: 'warning',
};

export function storyConnectivityStatus(
  cause: ConnectionCause
): StatusDotStatus {
  return MENU_STATUS[cause];
}

function fixedOfflineChoice(offline: boolean): OfflineNetworkController {
  return {
    isOffline: () => offline,
    setOffline: () => undefined,
    subscribe: () => () => undefined,
    ready: () => Promise.resolve(),
    persisted: () => Promise.resolve(),
  };
}

export function StoryAppStatus(props: {
  readonly cause: ConnectionCause;
}): JSX.Element {
  return (
    <OfflinePreferenceProvider
      controller={fixedOfflineChoice(props.cause === 'workingOffline')}
    >
      <StackHorizontal align="center" gap="sm">
        <WorkOfflineStatus />
        <ConnectionStatusIndicator cause={props.cause} />
      </StackHorizontal>
    </OfflinePreferenceProvider>
  );
}
