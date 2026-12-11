import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { SpaceSessionStatusProvider } from '@pkgs/space-ui-client-ts/space-shell';
import type { SpaceRole } from '@pkgs/space-ui-client-ts/space-types';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Icon } from '@pkgs/ui-root-client-ts/icon';
import {
  ActivityIcon,
  CircleCheckIcon,
  EyeIcon,
  WifiOffIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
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

function waiting(props: DeviceControlProps) {
  return props.hostOffline || props.checking || !props.online;
}

function useControlCopy(props: DeviceControlProps) {
  const { t } = useLingui();
  const role = () => (props.role === 'guest' ? t`Guest` : t`Host`);
  const host = () => props.hostName || t`The host`;
  const title = () => {
    if (props.following) return t`Spectating`;
    if (props.checking) return t`Connecting`;
    if (props.hostOffline) return t`Paused`;
    if (!props.online) return t`Offline`;
    return props.devices > 1 ? t`In control` : role();
  };
  const detail = () => {
    if (props.hostOffline) return t`${host()} is offline`;
    if (props.checking) return t`Waiting for the space to sync…`;
    if (!props.online) {
      if (props.following) return t`Reconnect to use this device.`;
      return props.role === 'guest'
        ? t`Play paused until you reconnect.`
        : t`Solo play only while offline.`;
    }
    if (props.following && props.failed)
      return t`Couldn’t switch devices. Try again.`;
    if (props.controllerAbsent) return t`Your other device is disconnected.`;
    if (props.hostWaiting) return t`Waiting for the host to resume control.`;
    return '';
  };
  return { title, role, detail };
}

function DeviceNotice(props: DeviceControlProps): JSX.Element {
  const copy = useControlCopy(props);
  const change = useControlChange(props);
  return (
    <Show when={copy.detail() || change() || props.offlineGuests}>
      <StackHorizontal
        role="status"
        aria-live="polite"
        align="center"
        gap="sm"
        paddingX="md"
      >
        <Icon
          icon={waiting(props) ? WifiOffIcon : ActivityIcon}
          size="sm"
          tone={waiting(props) ? 'warning' : 'info'}
        />
        <StackVertical grow shrink>
          <Show when={copy.detail()}>
            <Text
              variant="caption"
              tone={props.failed ? 'destructive' : 'secondary'}
              dataSet={
                props.hostOffline ? { testid: Handles.spaceHostOffline } : {}
              }
            >
              {copy.detail()}
              <Show when={props.hostOffline}>
                {' '}
                · <Trans>Reconnecting automatically</Trans>
              </Show>
            </Text>
          </Show>
          <Show when={!waiting(props) && change()}>
            <Text variant="caption" tone="info">
              {change()}
            </Text>
          </Show>
          <Show when={!waiting(props) && props.offlineGuests}>
            <Text variant="caption" tone="warning">
              <Trans>Disconnected: {props.offlineGuests}</Trans>
            </Text>
          </Show>
        </StackVertical>
      </StackHorizontal>
    </Show>
  );
}

export function SpaceDeviceControlBar(props: DeviceControlProps): JSX.Element {
  const copy = useControlCopy(props);
  const { t } = useLingui();
  const intent = () =>
    waiting(props) ? 'warning' : props.following ? 'info' : 'success';
  const icon = () =>
    waiting(props) ? WifiOffIcon : props.following ? EyeIcon : CircleCheckIcon;
  return (
    <StackHorizontal
      role="status"
      aria-live="polite"
      align="center"
      gap="xs"
      dataSet={{
        testid: 'space-device-control-status',
        control: props.following
          ? props.online
            ? 'following'
            : 'offline'
          : 'controlling',
      }}
    >
      <StackVertical>
        <Badge label={copy.title()} intent={intent()} icon={icon()} />
      </StackVertical>
      <VisuallyHidden>
        {copy.role()}{' '}
        <Show
          when={props.following}
          fallback={
            <Show when={!spaceReadOnly(props)}>
              <Trans>This device is in control.</Trans>
            </Show>
          }
        >
          <Show
            when={props.online}
            fallback={<Trans>Reconnect to use this device.</Trans>}
          >
            <Trans>Another device is in control.</Trans>
          </Show>
        </Show>
      </VisuallyHidden>
      <Show when={props.following}>
        <Button
          title={props.pending ? t`Switching…` : t`Take over`}
          aria-label={
            props.pending ? t`Switching…` : t`Take over on this device`
          }
          size="sm"
          disabled={!!waiting(props) || props.pending}
          onClick={props.onTakeControl}
          dataSet={{ testid: 'space-use-this-device' }}
        />
      </Show>
    </StackHorizontal>
  );
}

export function SpaceControlSession(
  props: DeviceControlProps & { readonly children: JSX.Element }
): JSX.Element {
  const readOnly = createMemo(() => spaceReadOnly(props));
  return (
    <SpaceSessionStatusProvider
      following={props.following}
      paused={readOnly() && !!waiting(props)}
      readOnly={readOnly()}
      toolbar={<SpaceDeviceControlBar {...props} />}
      content={<DeviceNotice {...props} />}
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
