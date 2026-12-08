import {
  GameActionBar,
  type GameActionItem,
} from '@pkgs/game-ui-client-ts/game-action-bar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EllipsisIcon } from '@pkgs/ui-root-client-ts/icons';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { pushEscapeDismissHandler } from '@pkgs/ui-root-shared-ts/escape-dismiss-stack';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, onSettled, Show } from 'solid-js';
import styles from './word-tile-workbench.module.css';

/** Word editing actions and full-width feedback, with clearance for session history. */
export function WordTileWorkbench(props: {
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      class={styles['workbench']}
      {...dataAttrs({ component: 'WordTileWorkbench' })}
    >
      {props.children}
    </div>
  );
}

function isPrimaryAction(item: GameActionItem): boolean {
  return item.emphasis === 'primary' || item.id === 'exchange-cancel';
}

function SecondaryActions(props: {
  items: readonly GameActionItem[];
  label: string;
  onDone: () => void;
}): JSX.Element {
  return (
    <div class={styles['secondary']} role="group" aria-label={props.label}>
      <GameActionBar
        items={props.items.map((item) => ({
          ...item,
          onPress: () => {
            item.onPress();
            props.onDone();
          },
        }))}
      />
    </div>
  );
}

/** Primary word action stays exposed; secondary tools use a named disclosure. */
export function WordTileActions(props: {
  items: readonly GameActionItem[];
  label: string;
  moreLabel: string;
  testId: string;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;
  const primary = () => props.items.filter(isPrimaryAction);
  const secondary = () => props.items.filter((item) => !isPrimaryAction(item));
  const close = (): void => {
    setOpen(false);
    root
      ?.querySelector<HTMLButtonElement>('[aria-expanded]')
      ?.focus({ preventScroll: true });
  };
  createEffect(open, (shown) =>
    shown
      ? pushEscapeDismissHandler(close, () => root?.isConnected === true)
      : undefined
  );
  return (
    <Show when={props.items.length > 0}>
      <div ref={root} {...dataAttrs({ component: 'WordTileActions' })}>
        <GameActionBar items={primary()} aria-label={props.label}>
          <Show when={secondary().length > 0}>
            <Button
              title={props.moreLabel}
              icon={EllipsisIcon}
              intent="neutral"
              variant="outline"
              aria-expanded={open()}
              dataSet={{ testid: `${props.testId}-more` }}
              onClick={() => setOpen((value) => !value)}
            />
          </Show>
        </GameActionBar>
        <Show when={open()}>
          <SecondaryActions
            items={secondary()}
            label={props.moreLabel}
            onDone={close}
          />
        </Show>
      </div>
    </Show>
  );
}

/** Disjoint full-sized blank-letter choices; typing a letter chooses it directly. */
export function WordTileLetterChoices(props: {
  label: string;
  onLetter?: (letter: string) => void;
  children: JSX.Element;
}): JSX.Element {
  const cue = useUiCue();
  let root: HTMLDivElement | undefined;
  const chooseKey = (event: KeyboardEvent): void => {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !/^[a-z]$/i.test(event.key)
    )
      return;
    event.preventDefault();
    cue('choose');
    props.onLetter?.(event.key.toUpperCase());
  };
  onSettled(() => {
    const previous = document.activeElement;
    const buttons = root?.querySelectorAll('button');
    for (const button of buttons ?? [])
      button.addEventListener('keydown', chooseKey);
    root
      ?.querySelector<HTMLButtonElement>('button')
      ?.focus({ preventScroll: true });
    return () => {
      for (const button of buttons ?? [])
        button.removeEventListener('keydown', chooseKey);
      if (
        root?.contains(document.activeElement) &&
        previous instanceof HTMLElement &&
        previous.isConnected
      )
        previous.focus({ preventScroll: true });
    };
  });
  return (
    <div
      ref={root}
      class={styles['letters']}
      role="group"
      aria-label={props.label}
      {...dataAttrs({ component: 'WordTileLetterChoices' })}
    >
      {props.children}
    </div>
  );
}

export { WordTileBlankContext } from './word-tile-blank-context';
export { WordTileWorkspace } from './word-tile-workspace';
