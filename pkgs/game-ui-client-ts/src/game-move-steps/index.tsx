import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { GameActionBar } from '../game-action-bar/index';

export type GameMoveStep = 'first' | 'back' | 'forward' | 'last';

export type GameMoveStepsProps = {
  /** Moves shown on the board now: 0 is the starting position. */
  readonly shown: number;
  /** Moves in the record. */
  readonly last: number;
  /** Whether the newest position is already on the board. */
  readonly atLast?: boolean | undefined;
  readonly onSeek: (ply: number) => void;
  /** Called instead of `onSeek` for the last step. */
  readonly onLast?: (() => void) | undefined;
  /** What each step is called to a screen reader. */
  readonly labels: Readonly<Record<GameMoveStep, string>>;
  readonly testIds: Readonly<Record<GameMoveStep, string>>;
  readonly testId: string;
  readonly 'aria-label': string;
};

type StepButtonProps = {
  readonly step: GameMoveStep;
  readonly source: GameMoveStepsProps;
  readonly title: JSX.Element;
  readonly icon: typeof ChevronLeftIcon;
  readonly disabled: boolean;
  readonly onPress: () => void;
};

function StepButton(props: StepButtonProps): JSX.Element {
  return (
    <Button
      title={props.title}
      aria-label={props.source.labels[props.step]}
      icon={props.icon}
      variant="outline"
      intent="neutral"
      disabled={props.disabled}
      onClick={() => props.onPress()}
      dataSet={{ testid: props.source.testIds[props.step] }}
    />
  );
}

/**
 * `GameMoveSteps` -- the four steps through a game's record, as commands in
 * the game's own bar: to the start, one move back, one move on, and to the
 * newest position.
 */
export function GameMoveSteps(props: GameMoveStepsProps): JSX.Element {
  const atStart = (): boolean => props.shown <= 0;
  const atLast = (): boolean => props.atLast ?? props.shown >= props.last;
  const toLast = (): void => {
    if (props.onLast) props.onLast();
    else props.onSeek(props.last);
  };
  return (
    <GameActionBar
      aria-label={props['aria-label']}
      items={[]}
      dataSet={{ testid: props.testId, 'move-steps': '' }}
    >
      <StepButton
        step="first"
        source={props}
        title={<Trans>Start</Trans>}
        icon={ChevronsLeftIcon}
        disabled={atStart()}
        onPress={() => props.onSeek(0)}
      />
      <StepButton
        step="back"
        source={props}
        title={<Trans>Back</Trans>}
        icon={ChevronLeftIcon}
        disabled={atStart()}
        onPress={() => props.onSeek(props.shown - 1)}
      />
      <StepButton
        step="forward"
        source={props}
        title={<Trans>Forward</Trans>}
        icon={ChevronRightIcon}
        disabled={props.shown >= props.last}
        onPress={() => props.onSeek(props.shown + 1)}
      />
      <StepButton
        step="last"
        source={props}
        title={<Trans>End</Trans>}
        icon={ChevronsRightIcon}
        disabled={atLast()}
        onPress={toLast}
      />
    </GameActionBar>
  );
}
