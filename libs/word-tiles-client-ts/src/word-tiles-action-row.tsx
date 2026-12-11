import { t } from '@lingui/core/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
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
  let root: HTMLDivElement | undefined;
  const exchanging = (): boolean =>
    props.actions.some((action) => action.id === 'exchange-cancel');
  const byId = createMemo(
    () => new Map(props.actions.map((action) => [action.id, action]))
  );
  const held = (ids: readonly string[]) => ids.filter((id) => byId().has(id));
  const toolIds = (): readonly string[] =>
    exchanging() ? ['exchange-cancel'] : ['shuffle', 'recall'];
  const primary = () => props.actions.filter(isPrimary).map(({ id }) => id);
  const rest = () =>
    props.actions
      .filter((action) => !isPrimary(action) && !toolIds().includes(action.id))
      .map(({ id }) => id);
  const close = (): void => {
    setOpen(false);
    root
      ?.querySelector<HTMLButtonElement>('[aria-expanded]')
      ?.focus({ preventScroll: true });
  };
  return (
    <Show when={props.actions.length > 0}>
      <div
        ref={root}
        role="group"
        aria-label={t`Word actions`}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !open()) return;
          event.stopPropagation();
          close();
        }}
      >
        <StackVertical gap="sm" paddingY="xs">
          <StackHorizontal gap="sm" align="center">
            <For each={held(toolIds())}>
              {(id) => (
                <Show when={byId().get(id)}>
                  {(action) => <Tool action={action()} />}
                </Show>
              )}
            </For>
            <StackVertical grow>
              <For each={primary()}>
                {(id) => (
                  <Show when={byId().get(id)}>
                    {(action) => <Primary action={action()} />}
                  </Show>
                )}
              </For>
            </StackVertical>
            <IconButton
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
            <StackHorizontal
              role="group"
              aria-label={t`More actions`}
              gap="sm"
              wrap
              justify="center"
            >
              <For each={rest()}>
                {(id) => (
                  <Show when={byId().get(id)}>
                    {(action) => <Secondary action={action()} onDone={close} />}
                  </Show>
                )}
              </For>
            </StackHorizontal>
          </Show>
        </StackVertical>
      </div>
    </Show>
  );
}
