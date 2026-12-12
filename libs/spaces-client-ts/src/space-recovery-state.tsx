import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { H1 } from '@pkgs/ui-root-client-ts/heading';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import {
  StateBlock,
  StateBlockIcon,
  type StateBlockTone,
} from '@pkgs/ui-root-client-ts/state-block';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { SpaceRecoveryBar } from './space-recovery-bar';

export type SpaceRecoveryStateProps = {
  readonly icon?: IconComponent | undefined;
  readonly tone?: StateBlockTone | undefined;
  readonly title: JSX.Element;
  readonly body?: string | undefined;
  readonly role?: 'alert' | 'status' | undefined;
  readonly testId?: string | undefined;
  readonly children?: JSX.Element | undefined;
};

function OpeningIcon(): JSX.Element {
  return <Spinner size="lg" decorative />;
}

export function SpaceRecoveryState(
  props: SpaceRecoveryStateProps
): JSX.Element {
  return (
    <StateBlock
      anchored
      role={props.role}
      dataSet={{
        component: 'SpaceRecoveryState',
        ...(props.testId === undefined ? {} : { testid: props.testId }),
      }}
    >
      <StateBlockIcon icon={props.icon ?? OpeningIcon} tone={props.tone} />
      <StackVertical width="full">
        <H1 align="center">{props.title}</H1>
      </StackVertical>
      <Show when={props.body}>
        <P variant="body" tone="secondary" align="center">
          {props.body}
        </P>
      </Show>
      <Show when={props.icon !== undefined}>
        <StackVertical width="full" paddingTop="md">
          <SpaceRecoveryBar>{props.children}</SpaceRecoveryBar>
        </StackVertical>
      </Show>
    </StateBlock>
  );
}
