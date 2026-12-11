import type { PuzzleActionBarSlot } from '@libs/game-puzzle-shared-ts/action-bar-plan';
import type { HintStage } from '@libs/game-puzzle-shared-ts/hint-stage';
import type { SolveStatus } from '@libs/game-puzzle-shared-ts/solve-status';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ArrowRightIcon,
  ChevronsRightIcon,
  EyeIcon,
  LightbulbIcon,
  RotateCcwIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';

export type PuzzleActionBarModel = {
  status: SolveStatus;
  hintStage: HintStage;
  /** Looking back at an earlier move: the hint waits for the latest. */
  canGoForward: boolean;
  onHint: () => void;
  onSolution: () => void;
  onRetry: () => void;
  onSkip: () => void;
  onNext: () => void;
};

type Slot<Id extends PuzzleActionBarSlot['id']> = Extract<
  PuzzleActionBarSlot,
  { id: Id }
>;

function HintButton(props: {
  slot: Slot<'hint'>;
  hintStage: HintStage;
  onHint: () => void;
  row?: boolean | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const mode = useLayoutMode();
  const revealing = (): boolean =>
    props.slot.hintLabel !== 'hint' && props.hintStage === 'solution';
  const compactReveal = (): boolean => revealing() && mode() === 'compact';
  return (
    <Button
      title={
        <Switch fallback={<Trans>Reveal move</Trans>}>
          <Match when={props.slot.hintLabel === 'hint'}>
            <Trans>Hint</Trans>
          </Match>
          <Match when={compactReveal()}>
            <Trans>Reveal</Trans>
          </Match>
          <Match when={revealing()}>
            <Trans>Reveal and end attempt</Trans>
          </Match>
        </Switch>
      }
      aria-label={compactReveal() ? t`Reveal and end attempt` : undefined}
      intent="neutral"
      variant="outline"
      size={props.row === true ? 'sm' : undefined}
      flex={props.row === true ? 'content' : undefined}
      icon={revealing() ? EyeIcon : LightbulbIcon}
      disabled={props.slot.disabled}
      onClick={() => props.onHint()}
      dataSet={{ testid: 'chess-puzzle-action-hint' }}
    />
  );
}

function SolutionButton(props: {
  slot: Slot<'solution'>;
  onSolution: () => void;
  row?: boolean | undefined;
  fullWidth?: boolean | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const mode = useLayoutMode();
  const compact = (): boolean => mode() === 'compact';
  return (
    <Button
      title={
        compact() ? (
          <Trans>Reveal</Trans>
        ) : (
          <Trans>Reveal and end attempt</Trans>
        )
      }
      aria-label={compact() ? t`Reveal and end attempt` : undefined}
      intent="neutral"
      variant="outline"
      size={props.row === true ? 'sm' : undefined}
      flex={props.row === true ? 'content' : undefined}
      icon={EyeIcon}
      fullWidth={props.fullWidth}
      disabled={props.slot.type === 'action' && props.slot.disabled}
      onClick={() => props.onSolution()}
      dataSet={{ testid: 'chess-puzzle-action-solution' }}
    />
  );
}

function RetryButton(props: {
  slot: Slot<'retry'>;
  onRetry: () => void;
  row?: boolean | undefined;
  fullWidth?: boolean | undefined;
}): JSX.Element {
  const prominent = (): boolean => props.slot.type === 'button';
  return (
    <Button
      title={<Trans>Retry</Trans>}
      intent={prominent() ? 'primary' : 'neutral'}
      variant={prominent() ? 'solid' : 'outline'}
      size={props.row === true ? 'sm' : undefined}
      flex={props.row === true ? 'content' : undefined}
      icon={RotateCcwIcon}
      fullWidth={props.fullWidth}
      disabled={props.slot.type === 'action' && props.slot.disabled}
      onClick={() => props.onRetry()}
      dataSet={{ testid: 'chess-puzzle-action-retry' }}
    />
  );
}

function NextButton(props: {
  onNext: () => void;
  row?: boolean | undefined;
  fullWidth?: boolean | undefined;
}): JSX.Element {
  return (
    <Button
      title={
        <Show when={props.fullWidth === true} fallback={<Trans>Next</Trans>}>
          <Trans>Next puzzle</Trans>
        </Show>
      }
      intent="primary"
      size={props.row === true ? 'sm' : undefined}
      flex={props.row === true ? 'content' : undefined}
      fullWidth={props.fullWidth}
      icon={ArrowRightIcon}
      onClick={() => props.onNext()}
      dataSet={{ testid: 'chess-puzzle-action-next' }}
    />
  );
}

/** One slot of the plan as its button; Skip is drawn after them. */
export function PuzzleActionButton(props: {
  slot: Exclude<PuzzleActionBarSlot, { id: 'skip' }>;
  model: PuzzleActionBarModel;
  /** The one thing to do now, on a row of its own. */
  fullWidth?: boolean | undefined;
  /** One of an even row of buttons: small, sharing the row equally. */
  row?: boolean | undefined;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.slot.id === 'hint' && props.slot} keyed>
        {(slot) => (
          <HintButton
            slot={slot}
            hintStage={props.model.hintStage}
            onHint={props.model.onHint}
            row={props.row}
          />
        )}
      </Match>
      <Match when={props.slot.id === 'solution' && props.slot} keyed>
        {(slot) => (
          <SolutionButton
            slot={slot}
            onSolution={props.model.onSolution}
            row={props.row}
            fullWidth={props.fullWidth}
          />
        )}
      </Match>
      <Match when={props.slot.id === 'retry' && props.slot} keyed>
        {(slot) => (
          <RetryButton
            slot={slot}
            onRetry={props.model.onRetry}
            row={props.row}
            fullWidth={props.fullWidth}
          />
        )}
      </Match>
      <Match when={props.slot.id === 'next'}>
        <NextButton
          onNext={props.model.onNext}
          row={props.row}
          fullWidth={props.fullWidth}
        />
      </Match>
    </Switch>
  );
}

/** Leaving this puzzle for the next: a quiet icon action after help. */
export function PuzzleSkipButton(props: {
  disabled: boolean;
  onSkip: () => void;
  fullWidth?: boolean | undefined;
  size?: 'sm' | undefined;
  /** Share a row equally with its neighbours. */
  flex?: number | 'content' | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const mode = useLayoutMode();
  const compact = (): boolean => mode() === 'compact';
  return (
    <Button
      title={compact() ? <Trans>Skip</Trans> : <Trans>Skip puzzle</Trans>}
      aria-label={compact() ? t`Skip puzzle` : undefined}
      intent="neutral"
      variant="outline"
      size={props.size}
      flex={props.flex}
      icon={ChevronsRightIcon}
      fullWidth={props.fullWidth}
      disabled={props.disabled}
      onClick={() => props.onSkip()}
      dataSet={{ testid: 'chess-puzzle-action-skip' }}
    />
  );
}
