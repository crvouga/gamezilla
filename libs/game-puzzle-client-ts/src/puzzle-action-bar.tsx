import type { PuzzleActionBarSlot } from '@libs/game-puzzle-shared-ts/action-bar-plan';
import { buildPuzzleActionBarPlan } from '@libs/game-puzzle-shared-ts/action-bar-plan';
import { GameCommandBar } from '@pkgs/game-ui-client-ts/game-command-bar';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import {
  type PuzzleActionBarModel,
  PuzzleActionButton,
  PuzzleSkipButton,
} from './puzzle-action-bar-items';

export type PuzzleActionBarProps = PuzzleActionBarModel & {
  /** Beside Skip, an equal button: looking back through the line. */
  beside?: JSX.Element | undefined;
  /**
   * The one way to the puzzle settings: rendered inline inside the compact
   * command row, or below the bar as a row on wide screens.
   */
  settings?: JSX.Element | undefined;
};

type ActionSlot = Exclude<PuzzleActionBarSlot, { id: 'skip' }>;

function skipSlotOf(
  slots: readonly PuzzleActionBarSlot[]
): Extract<PuzzleActionBarSlot, { id: 'skip' }> | undefined {
  return slots.find(
    (slot): slot is Extract<PuzzleActionBarSlot, { id: 'skip' }> =>
      slot.id === 'skip'
  );
}

/**
 * What is done about the puzzle, laid out consistently via `GameCommandBar`:
 * a promoted primary CTA on top when relevant (`Retry`, `Next`), above one
 * horizontal row of icon-equipped puzzle actions.
 */
export function PuzzleActionBar(props: PuzzleActionBarProps): JSX.Element {
  const mode = useLayoutMode();
  const slots = createMemo(() =>
    buildPuzzleActionBarPlan({
      status: props.status,
      hintStage: props.hintStage,
      canGoForward: props.canGoForward,
    })
  );
  const actions = (): ActionSlot[] =>
    slots().filter((slot): slot is ActionSlot => slot.id !== 'skip');
  const skip = () => skipSlotOf(slots());
  const lead = (): ActionSlot | undefined =>
    actions().find(
      (slot) =>
        (slot.id === 'retry' && slot.type === 'button') || slot.id === 'next'
    );
  const rest = (): ActionSlot[] => {
    const promoted = lead();
    return actions().filter((slot) => slot !== promoted);
  };
  return (
    <GameCommandBar
      primary={
        <Show when={lead()} keyed>
          {(slot) => <PuzzleActionButton slot={slot} model={props} fullWidth />}
        </Show>
      }
      footer={<Show when={mode() === 'wide'}>{props.settings}</Show>}
    >
      <StackHorizontal
        align="center"
        gap="sm"
        wrap
        testId="chess-puzzle-action-row"
      >
        <For each={rest()}>
          {(slot) => <PuzzleActionButton slot={slot} model={props} row />}
        </For>
        <Show when={skip()}>
          {(slot) => (
            <PuzzleSkipButton
              disabled={slot().disabled}
              onSkip={props.onSkip}
              size="sm"
              flex="content"
            />
          )}
        </Show>
        {props.beside}
        <Show when={mode() === 'compact'}>{props.settings}</Show>
      </StackHorizontal>
    </GameCommandBar>
  );
}
