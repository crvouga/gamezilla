import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { SpaceSessionStatusProvider } from '@pkgs/space-ui-client-ts/space-shell';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Icon } from '@pkgs/ui-root-client-ts/icon';
import { SmartphoneIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { useSpaceDeviceControl } from './use-space-device-control';

type DeviceControlProps = {
  readonly following: boolean;
  readonly online: boolean;
  readonly devices: number;
  readonly pending?: boolean;
  readonly failed?: boolean;
  readonly onTakeControl: () => void;
};

function DeviceControlDetail(props: DeviceControlProps): JSX.Element {
  return (
    <Show
      when={props.failed}
      fallback={
        <Text variant="caption" tone="secondary">
          <Show
            when={props.following}
            fallback={<Trans>{props.devices} devices connected</Trans>}
          >
            <Show
              when={props.online}
              fallback={<Trans>Reconnect to use this device.</Trans>}
            >
              <Trans>Another device is in control.</Trans>
            </Show>
          </Show>
        </Text>
      }
    >
      <Text variant="caption" tone="destructive" role="alert">
        <Trans>Could not switch devices. Try again.</Trans>
      </Text>
    </Show>
  );
}

function DeviceControlCopy(props: DeviceControlProps): JSX.Element {
  return (
    <StackVertical grow shrink>
      <Text variant="label">
        <Show
          when={props.following}
          fallback={<Trans>This device is in control.</Trans>}
        >
          <Trans>Following along</Trans>
        </Show>
      </Text>
      <DeviceControlDetail {...props} />
    </StackVertical>
  );
}

/**
 * The bar a space shows while one account is open on several devices: which
 * device is in control, and the action that takes control on this one.
 */
export function SpaceDeviceControlBar(props: DeviceControlProps): JSX.Element {
  return (
    <Show
      when={props.following || props.devices > 1}
      fallback={
        <StackVertical
          hidden
          dataSet={{
            testid: 'space-device-control-status',
            control: 'controlling',
          }}
        />
      }
    >
      <ToastStack persistent dataSet={{ component: 'SpaceDeviceControl' }}>
        <Surface
          kind="panel"
          direction="horizontal"
          align="center"
          gap="md"
          paddingX="md"
          paddingY="sm"
          role="status"
          aria-live="polite"
          dataSet={{
            testid: 'space-device-control-status',
            control: props.following
              ? props.online
                ? 'following'
                : 'offline'
              : 'controlling',
          }}
        >
          <Icon icon={SmartphoneIcon} tone="secondary" />
          <DeviceControlCopy {...props} />
          <Show when={props.following}>
            <Button
              title={
                props.pending ? (
                  <Trans>Switching devices…</Trans>
                ) : (
                  <Trans>Use this device</Trans>
                )
              }
              size="sm"
              intent="neutral"
              variant="outline"
              disabled={!props.online || props.pending}
              onClick={props.onTakeControl}
              dataSet={{ testid: 'space-use-this-device' }}
            />
          </Show>
        </Surface>
      </ToastStack>
    </Show>
  );
}

export function SpaceDeviceControlProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const control = useSpaceDeviceControl();
  return (
    <SpaceSessionStatusProvider
      readOnly={control.following()}
      content={
        <SpaceDeviceControlBar
          following={control.following()}
          online={control.online()}
          devices={control.devices()}
          pending={control.pending()}
          failed={control.failed()}
          onTakeControl={control.takeControl}
        />
      }
    >
      {props.children}
    </SpaceSessionStatusProvider>
  );
}
