import { t } from '@lingui/core/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { createFocusTarget } from '@pkgs/ui-root-client-ts/focus';
import { Icon } from '@pkgs/ui-root-client-ts/icon';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import {
  ArrowLeftRightIcon,
  CheckIcon,
  ChevronsRightIcon,
  EllipsisIcon,
  RedoIcon,
  ShuffleIcon,
  UndoIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useDocumentShortcuts } from '@pkgs/ui-root-client-ts/use-document-shortcuts';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show } from 'solid-js';

export type WordTilesRowAction = {
  readonly id: string;
  readonly label: string;
  readonly testId: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly emphasis?: 'primary' | undefined;
};

const ICONS: Readonly<Record<string, IconComponent>> = {
  shuffle: ShuffleIcon,
  recall: XIcon,
  'exchange-cancel': XIcon,
  undo: UndoIcon,
  redo: RedoIcon,
  pass: ChevronsRightIcon,
  exchange: ArrowLeftRightIcon,
};

function iconOf(id: string): IconComponent {
  return ICONS[id] ?? CheckIcon;
}

function Tool(props: { action: WordTilesRowAction }): JSX.Element {
  return (
    <IconButton
      label={props.action.label}
      size="lg"
      background="surfaceElevated"
      tooltipFloating
      disabled={props.action.disabled}
      dataSet={{ testid: props.action.testId }}
      onClick={() => props.action.onPress()}
    >
      <Icon icon={iconOf(props.action.id)} />
    </IconButton>
  );
}

function Primary(props: { action: WordTilesRowAction }): JSX.Element {
  return (
    <Button
      title={props.action.label}
      icon={iconOf(props.action.id)}
      fullWidth
      disabled={props.action.disabled}
      dataSet={{ testid: props.action.testId, action: props.action.id }}
      onClick={() => props.action.onPress()}
    />
  );
}

function Secondary(props: {
  action: WordTilesRowAction;
  onDone: () => void;
}): JSX.Element {
  return (
    <Button
      title={props.action.label}
      icon={iconOf(props.action.id)}
      intent="neutral"
      variant="outline"
      disabled={props.action.disabled}
      dataSet={{ testid: props.action.testId, action: props.action.id }}
      onClick={() => {
        props.action.onPress();
        props.onDone();
      }}
    />
  );
}

function isPrimary(action: WordTilesRowAction): boolean {
  return action.emphasis === 'primary';
}

function toolIds(actions: readonly WordTilesRowAction[]): readonly string[] {
  const ids = actions.map((action) => action.id);
  return ids.includes('exchange-cancel')
    ? ['exchange-cancel']
    : ids.filter((id) => id === 'shuffle' || id === 'recall');
}

function restIds(actions: readonly WordTilesRowAction[]): readonly string[] {
  return actions
    .filter((action) => !isPrimary(action))
    .map((action) => action.id)
    .filter((id) => !toolIds(actions).includes(id));
}

function useActionsById(actions: () => readonly WordTilesRowAction[]) {
  return createMemo(
    () => new Map(actions().map((action) => [action.id, action]))
  );
}

function ActionList(props: {
  readonly actions: readonly WordTilesRowAction[];
  readonly ids: readonly string[];
  readonly render: (action: () => WordTilesRowAction) => JSX.Element;
}): JSX.Element {
  const byId = useActionsById(() => props.actions);
  return (
    <For each={props.ids}>
      {(id) => <Show when={byId().get(id)}>{props.render}</Show>}
    </For>
  );
}

function MoreList(props: {
  readonly actions: readonly WordTilesRowAction[];
  readonly onDone: () => void;
}): JSX.Element {
  return (
    <StackHorizontal
      role="group"
      aria-label={t`More actions`}
      gap="sm"
      wrap
      justify="center"
    >
      <ActionList
        actions={props.actions}
        ids={restIds(props.actions)}
        render={(action) => (
          <Secondary action={action()} onDone={props.onDone} />
        )}
      />
    </StackHorizontal>
  );
}

/**
 * The rack's commands as one even row under it: the rack tools (shuffle,
 * recall), the move in the middle, and everything rarer (undo, pass,
 * exchange) behind More actions. Choosing one closes the list and returns
 * focus to its button, as does Escape.
 */
export function WordTilesActionRow(props: {
  readonly actions: readonly WordTilesRowAction[];
  readonly testId: string;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  const more = createFocusTarget();
  const primaryIds = () => props.actions.filter(isPrimary).map(({ id }) => id);
  const close = (): void => {
    setOpen(false);
    more.focus({ preventScroll: true });
  };
  useDocumentShortcuts({
    enabled: open,
    onKeyDown: (event) => {
      if (event.key !== 'Escape') return undefined;
      close();
      return true;
    },
  });
  return (
    <Show when={props.actions.length > 0}>
      <StackVertical
        role="group"
        aria-label={t`Word actions`}
        gap="sm"
        paddingY="xs"
      >
        <StackHorizontal gap="sm" align="center">
          <ActionList
            actions={props.actions}
            ids={toolIds(props.actions)}
            render={(action) => <Tool action={action()} />}
          />
          <StackVertical grow>
            <ActionList
              actions={props.actions}
              ids={primaryIds()}
              render={(action) => <Primary action={action()} />}
            />
          </StackVertical>
          <IconButton
            focusTarget={more.target}
            label={t`More actions`}
            size="lg"
            background="surfaceElevated"
            tooltip="none"
            aria-expanded={open()}
            dataSet={{ testid: `${props.testId}-more` }}
            onClick={() => setOpen((value) => !value)}
          >
            <EllipsisIcon />
          </IconButton>
        </StackHorizontal>
        <Show when={open()}>
          <MoreList actions={props.actions} onDone={close} />
        </Show>
      </StackVertical>
    </Show>
  );
}
