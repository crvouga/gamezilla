import type { PuzzlePlayerProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import type {
  GameBoardProps,
  GameSimulationControls,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameRules, GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { PuzzleRules } from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { JSX } from '@solidjs/web';

export type PracticeBoardProps = {
  readonly position: string;
  readonly lastAction?: string | null | undefined;
  readonly moveCount: number;
  readonly syncKey: number;
  readonly complete: boolean;
  readonly readOnly: boolean;
  readonly showGuide: boolean;
  readonly onAction: (action: string) => void;
  readonly onLeave: () => void;
  readonly onGuide: (focus: string | null) => void;
};

type StepCopy = {
  readonly id: string;
  readonly objective: () => string;
  readonly title: () => string;
  readonly explanation?: () => string;
  readonly prompt: () => string;
  readonly challenge?: () => string;
  readonly focusPrompt?: (
    focus: string,
    position: string,
    moveCount: number
  ) => string;
  readonly nextPrompt?: (position: string, moveCount: number) => string;
  readonly mistakePrompt?: (
    action: string,
    position: string,
    moveCount: number
  ) => string | null;
  readonly success: () => string;
};

export type LessonStep = StepCopy & {
  readonly Board: (props: PracticeBoardProps) => JSX.Element;
  readonly initial: () => string;
  readonly definition?: string | undefined;
  readonly play: (
    position: string,
    action: string,
    moveIndex: number
  ) => string | null;
  readonly reachedGoal?: (position: string, moveCount: number) => boolean;
};

export type GameLesson = readonly [LessonStep, LessonStep, ...LessonStep[]];

type MatchBoard = (
  props: GameBoardProps &
    Pick<PracticeBoardProps, 'onGuide' | 'showGuide' | 'moveCount'>
) => JSX.Element;

export function practiceBoard(
  Board: MatchBoard,
  options: {
    readonly side?: GameSide;
    readonly hand?: (position: string) => string;
    readonly setup?: string;
    readonly simulationInput?: (input: unknown) => string | null;
  } = {}
): LessonStep['Board'] {
  return (props) => {
    const encodeInput = options.simulationInput;
    const simulation: GameSimulationControls | undefined = encodeInput && {
      sides: ['white'],
      get paused() {
        return props.complete || props.readOnly;
      },
      stale: false,
      onInput: (_side, input) => {
        const action = encodeInput(input);
        if (action !== null) props.onAction(action);
      },
      onRelease: () => undefined,
    };
    return (
      <Board
        position={props.position}
        lastAction={props.lastAction}
        moveCount={props.moveCount}
        orientation={options.side ?? 'white'}
        interactive={!props.complete && !props.readOnly}
        hand={options.hand?.(props.position) ?? null}
        setup={options.setup ?? null}
        committed={[]}
        commitment={null}
        syncKey={props.syncKey}
        sound={true}
        testId="practice-board"
        onAction={props.onAction}
        showGuide={props.showGuide}
        onGuide={props.onGuide}
        simulation={simulation}
      />
    );
  };
}

export function turnLessonStep(
  rules: GameRules,
  Board: LessonStep['Board'],
  step: StepCopy & {
    readonly before: readonly string[];
    readonly action: string;
    readonly accepts?: (action: string) => boolean;
  }
): LessonStep {
  return {
    ...step,
    Board,
    initial: () => rules.replay(step.before, step.before.length),
    play: (position, action) =>
      (step.accepts ? step.accepts(action) : action === step.action)
        ? (rules.play(position, action, '', step.before)?.position ?? null)
        : null,
  };
}

export type TurnLessonMove = {
  readonly action: string;
  readonly accepts?: (action: string) => boolean;
  readonly reply?: string;
  readonly prompt?: () => string;
  readonly focusPrompt?: (focus: string) => string;
  readonly mistakePrompt?: (action: string) => string | null;
};

export function turnLessonSequence(
  rules: GameRules,
  Board: LessonStep['Board'],
  step: StepCopy & {
    readonly before: readonly string[];
    readonly turns: readonly [TurnLessonMove, ...TurnLessonMove[]];
  }
): LessonStep {
  const historyBefore = (turnIndex: number): readonly string[] => {
    const history = [...step.before];
    for (let i = 0; i < turnIndex; i++) {
      const turn = step.turns[i];
      if (!turn) break;
      history.push(turn.action);
      if (turn.reply !== undefined) history.push(turn.reply);
    }
    return history;
  };
  return {
    ...step,
    Board,
    initial: () => rules.replay(step.before, step.before.length),
    play: (position, action, moveIndex) => {
      const turn = step.turns[moveIndex];
      if (!turn) return null;
      const accepted = turn.accepts
        ? turn.accepts(action)
        : action === turn.action;
      if (!accepted) return null;
      const before = historyBefore(moveIndex);
      const afterPlayer = rules.play(position, action, '', before)?.position;
      if (afterPlayer === undefined) return null;
      if (turn.reply === undefined) return afterPlayer;
      return (
        rules.play(afterPlayer, turn.reply, '', [...before, action])
          ?.position ?? null
      );
    },
    reachedGoal: (_position, moveCount) => moveCount >= step.turns.length,
    nextPrompt: (position, moveCount) =>
      step.turns[moveCount]?.prompt?.() ??
      step.nextPrompt?.(position, moveCount) ??
      step.prompt(),
    focusPrompt: (focus, position, moveCount) =>
      step.turns[moveCount]?.focusPrompt?.(focus) ??
      step.focusPrompt?.(focus, position, moveCount) ??
      step.prompt(),
    mistakePrompt: (action, position, moveCount) =>
      step.turns[moveCount]?.mistakePrompt?.(action) ??
      step.mistakePrompt?.(action, position, moveCount) ??
      null,
  };
}

export function puzzleLessonStep(
  rules: PuzzleRules,
  Player: (
    props: PuzzlePlayerProps & {
      readonly onLeave: () => void;
    }
  ) => JSX.Element,
  step: StepCopy & {
    readonly definition: string;
    readonly before?: readonly string[];
    readonly accepts?: (action: string) => boolean;
    readonly reachedGoal?: (state: string) => boolean;
    readonly initial?: () => string;
  }
): LessonStep {
  return {
    ...step,
    initial:
      step.initial ??
      (() => {
        let start = rules.initial(step.definition);
        for (const action of step.before ?? []) {
          if (!start.accepted) break;
          start = rules.apply(step.definition, start.state, action);
        }
        if (!start.accepted)
          throw new Error(start.issues.map((issue) => issue.message).join(' '));
        return start.state;
      }),
    Board: (props) => (
      <Player
        definition={step.definition}
        state={props.position}
        disabled={props.readOnly || props.complete}
        onAction={props.onAction}
        onLeave={props.onLeave}
        context={{ kind: 'single', shellOffersWayOn: true }}
      />
    ),
    play: (state, action) => {
      if (step.accepts && !step.accepts(action)) return null;
      const change = rules.apply(step.definition, state, action);
      return change.accepted ? change.state : null;
    },
  };
}
