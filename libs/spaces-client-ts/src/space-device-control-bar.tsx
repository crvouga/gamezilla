import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { SpaceSessionStatusProvider } from '@pkgs/space-ui-client-ts/space-shell';
import type { SpaceRole } from '@pkgs/space-ui-client-ts/space-types';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Icon } from '@pkgs/ui-root-client-ts/icon';
import {
  CircleCheckIcon,
  EyeIcon,
  WifiOffIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';
import { useSpaceDeviceControl } from './use-space-device-control';

type DeviceControlProps = {
  readonly role?: SpaceRole;
  readonly hostName?: string;
  readonly hostOffline?: boolean;
  readonly hostWaiting?: boolean;
  readonly checking?: boolean;
  readonly following: boolean;
  readonly online: boolean;
  readonly devices: number;
  readonly controllerAbsent?: boolean;
  readonly offlineGuests?: string;
  readonly pending?: boolean;
  readonly failed?: boolean;
  readonly onTakeControl: () => void;
};

function spaceReadOnly(props: DeviceControlProps): boolean {
  return (
    props.following ||
    !!props.checking ||
    !!props.hostOffline ||
    (props.role === 'guest' && !props.online)
  );
}

function useControlChange(props: DeviceControlProps) {
  const { t } = useLingui();
  const timers = useTimers();
  const [message, setMessage] = createSignal('');
  let previous: boolean | undefined;
  let disconnected = false;
  createEffect(
    () => ({
      following: props.following,
      checking: props.checking,
      offline: !props.online || props.hostOffline,
    }),
    ({ following, checking, offline }) => {
      setMessage('');
      if (checking) return;
      if (offline) {
        disconnected = true;
        return;
      }
      if (previous !== undefined && previous !== following) {
        setMessage(
          following
            ? t`Control moved to another device.`
            : t`Control moved here.`
        );
      } else if (disconnected) setMessage(t`Reconnected to the space.`);
      previous = following;
      disconnected = false;
      const timer = timers.setTimeout(() => setMessage(''), 5000);
      return () => timers.clearTimeout(timer);
    }
  );
  return message;
}

function useControlCopy(props: DeviceControlProps) {
  const { t } = useLingui();
  const guest = () => props.role === 'guest';
  const host = () => props.hostName || t`The host`;
  const title = () => {
    if (props.hostOffline) return t`${host()} is offline`;
    if (props.checking) return t`Checking connection…`;
    if (props.following)
      return guest() ? t`Guest · Spectating` : t`Host · Spectating`;
    if (!props.online) return guest() ? t`Guest · Offline` : t`Host · Offline`;
    if (guest()) return t`Guest · Your device is active`;
    return props.devices > 1
      ? t`Host · ${props.devices} devices`
      : t`Host · You’re in control`;
  };
  const offlineDetail = () => {
    if (props.following) return t`Offline. Reconnect to use this device.`;
    return guest()
      ? t`Play is paused. You’ll rejoin when you reconnect.`
      : t`Shared play is unavailable here. Supported solo games still work.`;
  };
  const spectatorDetail = () => {
    if (props.pending)
      return t`Waiting for confirmation. You’re still spectating.`;
    if (props.failed)
      return t`Could not switch devices. You’re still spectating. Try again.`;
    if (props.controllerAbsent)
      return t`Another device is in control. It’s no longer in the space.`;
    return t`Another device is in control. Switch to play here.`;
  };
  const detail = () => {
    if (props.hostOffline)
      return t`Play is paused. You’ll reconnect automatically when the host returns.`;
    if (props.checking) return t`Wait for the space to sync before playing.`;
    if (!props.online) return offlineDetail();
    if (props.following) return spectatorDetail();
    if (guest())
      return t`${host()} chooses the game. You control your own actions.`;
    return props.devices > 1
      ? t`This device is in control.`
      : t`You choose the game and manage the space.`;
  };
  return { title, detail };
}

function ControlMessage(props: DeviceControlProps): JSX.Element {
  const copy = useControlCopy(props);
  const change = useControlChange(props);
  const waiting = () => props.hostOffline || props.checking || !props.online;
  return (
    <StackVertical grow shrink>
      <Text
        variant="label"
        dataSet={props.hostOffline ? { testid: Handles.spaceHostOffline } : {}}
      >
        {copy.title()}
      </Text>
      <Text
        variant="caption"
        tone={props.failed && !waiting() ? 'destructive' : 'secondary'}
      >
        {copy.detail()}
      </Text>
      <Show when={!waiting() && props.hostWaiting}>
        <Text variant="caption" tone="warning">
          <Trans>Waiting for the host to resume control.</Trans>
        </Text>
      </Show>
      <Show when={!waiting() && change()}>
        <Text variant="caption" tone="info">
          {change()}
        </Text>
      </Show>
      <Show when={!waiting() && props.offlineGuests}>
        <Text variant="caption" tone="warning">
          <Trans>Disconnected: {props.offlineGuests}</Trans>
        </Text>
      </Show>
    </StackVertical>
  );
}

export function SpaceDeviceControlBar(props: DeviceControlProps): JSX.Element {
  const waiting = () => props.hostOffline || props.checking || !props.online;
  return (
    <Surface
      kind="panel"
      direction="horizontal"
      align="center"
      gap="sm"
      paddingX="md"
      paddingY="sm"
      role="status"
      aria-live="polite"
      aria-atomic={true}
      dataSet={{
        testid: 'space-device-control-status',
        control: props.following
          ? props.online
            ? 'following'
            : 'offline'
          : 'controlling',
      }}
    >
      <Icon
        icon={
          waiting() ? WifiOffIcon : props.following ? EyeIcon : CircleCheckIcon
        }
        tone={waiting() ? 'warning' : props.following ? 'info' : 'success'}
      />
      <ControlMessage {...props} />
      <Show when={props.following}>
        <Button
          title={
            props.pending && !waiting() ? (
              <Trans>Switching…</Trans>
            ) : (
              <Trans>Use this device</Trans>
            )
          }
          size="sm"
          disabled={!!waiting() || props.pending}
          onClick={props.onTakeControl}
          dataSet={{ testid: 'space-use-this-device' }}
        />
      </Show>
    </Surface>
  );
}

export function SpaceControlSession(
  props: DeviceControlProps & { readonly children: JSX.Element }
): JSX.Element {
  return (
    <SpaceSessionStatusProvider
      following={props.following}
      paused={
        spaceReadOnly(props) &&
        (!props.online || !!props.checking || !!props.hostOffline)
      }
      readOnly={spaceReadOnly(props)}
      content={<SpaceDeviceControlBar {...props} />}
    >
      {props.children}
    </SpaceSessionStatusProvider>
  );
}

export function SpaceDeviceControlProvider(props: {
  readonly role: SpaceRole;
  readonly hostName: string;
  readonly hostOffline: boolean;
  readonly checking: boolean;
  readonly children: JSX.Element;
}): JSX.Element {
  const control = useSpaceDeviceControl();
  return (
    <SpaceControlSession
      role={props.role}
      hostName={props.hostName}
      hostOffline={props.hostOffline}
      checking={
        !props.hostOffline &&
        control.network() &&
        (props.checking || !control.online())
      }
      following={control.following()}
      online={control.online()}
      devices={control.devices()}
      controllerAbsent={control.controllerAbsent()}
      hostWaiting={control.hostWaiting()}
      offlineGuests={control.offlineGuests()}
      pending={control.pending()}
      failed={control.failed()}
      onTakeControl={control.takeControl}
    >
      {props.children}
    </SpaceControlSession>
  );
}
