import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import {
  ArrowLeftRightIcon,
  ArrowUpDownIcon,
  CheckIcon,
  ChevronsRightIcon,
  CompassIcon,
  PlayIcon,
  RedoIcon,
  ShuffleIcon,
  UndoIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import styles from '../game-session-layout/fixed-stage.module.css';

export type GameActionIconName =
  | 'check'
  | 'cancel'
  | 'undo'
  | 'redo'
  | 'shuffle'
  | 'skip'
  | 'exchange'
  | 'move'
  | 'wall-h'
  | 'wall-v'
  | 'play';

const GAME_ACTION_ICONS: Readonly<Record<GameActionIconName, IconComponent>> = {
  check: CheckIcon,
  cancel: XIcon,
  undo: UndoIcon,
  redo: RedoIcon,
  shuffle: ShuffleIcon,
  skip: ChevronsRightIcon,
  exchange: ArrowLeftRightIcon,
  move: CompassIcon,
  'wall-h': ArrowLeftRightIcon,
  'wall-v': ArrowUpDownIcon,
  play: PlayIcon,
};

const ACTION_ICON_LOOKUP: Readonly<Record<string, IconComponent>> =
  GAME_ACTION_ICONS;

function resolveActionIcon(item: GameActionItem): IconComponent | undefined {
  if (typeof item.icon === 'string') return ACTION_ICON_LOOKUP[item.icon];
  if (item.icon !== undefined) return item.icon;
  return ACTION_ICON_LOOKUP[item.id];
}

export type GameActionItem = {
  id: string;
  label: JSX.Element;
  icon?: IconComponent | GameActionIconName | undefined;
  testId: string;
  onPress: () => void;
  disabled?: boolean | undefined;
  emphasis?: 'primary' | undefined;
  pressed?: boolean | undefined;
};

export type GameActionBarProps = {
  items: readonly GameActionItem[];
  /** The frame's own commands, after the game's actions. */
  children?: JSX.Element | undefined;
  /** Names the group of actions. */
  'aria-label'?: string | undefined;
  /**
   * `full` (default): a row of its own. `content`: only as wide as its
   * buttons, so it can share a wrapping row with another command (the
   * record's "History and stats").
   */
  width?: 'full' | 'content' | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function ActionButton(props: {
  item: GameActionItem | undefined;
}): JSX.Element {
  const primary = (): boolean =>
    props.item?.emphasis === 'primary' || props.item?.pressed === true;
  return (
    <Show when={props.item}>
      {(item) => (
        <Button
          title={item().label}
          icon={resolveActionIcon(item())}
          intent={primary() ? 'primary' : 'neutral'}
          variant={primary() ? 'solid' : 'outline'}
          disabled={item().disabled}
          aria-pressed={item().pressed}
          onClick={() => item().onPress()}
          dataSet={{ testid: item().testId, action: item().id }}
        />
      )}
    </Show>
  );
}

/**
 * `GameActionBar` -- what a person can do in the game right now, as one
 * wrapping row of buttons: the game's own actions (`items`) and then the
 * frame's commands (`children`: resign, offer a draw). Secondary (outlined)
 * by default; `emphasis: 'primary'` for the one next step; `pressed` makes an
 * item a tool toggle (`aria-pressed`), so the chosen tool is announced, not
 * only colored. No margins of its own, so it sits in a sticky footer as well
 * as under the board; with nothing to show it draws nothing.
 *
 * @example
 * ```tsx
 * <GameActionBar
 *   aria-label="Actions"
 *   items={[
 *     { id: 'move', label: 'Move', testId: 'game-mode-move', onPress: move, pressed: true },
 *     { id: 'pass', label: 'Pass', testId: 'game-pass', onPress: pass, emphasis: 'primary' },
 *   ]}
 * >
 *   <Button title="Resign" intent="neutral" variant="outline" onClick={resign} />
 * </GameActionBar>
 * ```
 */
export function GameActionBar(props: GameActionBarProps): JSX.Element {
  const commands = createScreenSlot(() => props.children);
  const items = createMemo(
    () => new Map(props.items.map((item) => [item.id, item]))
  );
  const ids = createMemo(() => [...items().keys()]);
  return (
    <Show when={props.items.length > 0 || commands.present()}>
      <div
        class={[
          'flex flex-row flex-wrap items-center gap-2 min-w-0 max-w-full shrink *:max-w-full',
          { 'w-full': props.width !== 'content' },
        ]}
        role="group"
        aria-label={props['aria-label']}
        {...dataAttrs({ component: 'GameActionBar', ...props.dataSet })}
      >
        <For each={ids()}>
          {(id) => <ActionButton item={items().get(id)} />}
        </For>
        <Show when={commands.present()}>{commands.content()}</Show>
      </div>
    </Show>
  );
}

export type GameCommandBarProps = {
  /** High-intent next action stacked above the command row. */
  readonly primary?: JSX.Element | undefined;
  /** Single horizontal row of secondary game actions with icons. */
  readonly children?: JSX.Element | undefined;
  /** Optional compact status or supplementary notes below the command row. */
  readonly footer?: JSX.Element | undefined;
  /** Render inside a bottom/side command bar or inside an end-game dialog. */
  readonly layout?: 'bar' | 'dialog' | undefined;
  readonly 'aria-label'?: string | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

/**
 * `GameCommandBar` -- consistent action bar shared across game sessions,
 * matchmaking, puzzle packs, and chess puzzles: an optional promoted primary
 * CTA above a single horizontal row of icon-equipped actions.
 */
export function GameCommandBar(props: GameCommandBarProps): JSX.Element {
  const primary = createScreenSlot(() => props.primary);
  const row = createScreenSlot(() => props.children);
  const footer = createScreenSlot(() => props.footer);
  return (
    <Show when={primary.present() || row.present() || footer.present()}>
      <div
        class={styles['commandBar']}
        data-layout={props.layout ?? 'bar'}
        role={props['aria-label'] !== undefined ? 'group' : undefined}
        aria-label={props['aria-label']}
        {...dataAttrs({ component: 'GameCommandBar', ...props.dataSet })}
      >
        <Show when={primary.present()}>
          <div class={styles['primary']} data-command-part="primary">
            {primary.content()}
          </div>
        </Show>
        <Show when={row.present()}>
          <div class={styles['row']} data-command-part="row">
            {row.content()}
          </div>
        </Show>
        <Show when={footer.present()}>
          <div class={styles['footer']} data-command-part="footer">
            {footer.content()}
          </div>
        </Show>
      </div>
    </Show>
  );
}
