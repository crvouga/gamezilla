import { useStoryPuzzlePlaces } from '@libs/game-puzzle-client-ts/puzzle-places-story.example';
import {
  PUZZLE_PLAY_STORY_ARGS,
  PuzzleStageScreenView,
  STORY_LINE,
  storyLine,
} from '@libs/game-puzzle-client-ts/puzzle-screen-story.example';
import { type Accessor, createSignal } from 'solid-js';
import { ChessPuzzleBoard } from './chess-puzzle-board';

const STEPS = [
  { position: STORY_LINE.start, move: 'f3e5', reply: 'g4d1' },
  { position: STORY_LINE.afterBxd1, move: 'c4f7', reply: 'e8e7' },
  { position: STORY_LINE.afterKe7, move: 'c3d5', reply: 'c3d5' },
] as const;

const noop = (): void => {};

function pliesAfter(step: number): number {
  return Math.min(6, 1 + step * 2);
}

function createJourney() {
  const [step, setStep] = createSignal(0);
  const [wrong, setWrong] = createSignal(false);
  const [hint, setHint] = createSignal(false);
  const [revision, setRevision] = createSignal(0);
  const solved = () => step() === STEPS.length;
  const position = () =>
    wrong() ? STORY_LINE.wrong : (STEPS[step()]?.position ?? STORY_LINE.mate);
  const lastAction = () =>
    step() > 0 ? (STEPS[step() - 1]?.reply ?? null) : 'g7g6';
  const retry = () => {
    setWrong(false);
    setHint(false);
    setRevision((value) => value + 1);
  };
  const play = (action: string) => {
    if (action === STEPS[step()]?.move) {
      setStep((value) => value + 1);
      setHint(false);
    } else if (step() === 0 && action === 'c3d5') setWrong(true);
  };
  const places = useStoryPuzzlePlaces({
    stage: () => (solved() ? 'finished' : 'playing'),
    place: () => ({ screen: 'play' }),
    onOpen: noop,
    onBack: noop,
  });
  return {
    step,
    wrong,
    hint,
    revision,
    solved,
    position,
    lastAction,
    retry,
    play,
    places,
    showHint: () => setHint(true),
  };
}

type Journey = ReturnType<typeof createJourney>;

function journeyCoach(journey: Journey): string {
  if (journey.wrong())
    return 'That knight move misses the tactic. Retry from the same position.';
  if (journey.solved()) return 'Checkmate. Puzzle solved.';
  return journey.hint()
    ? 'Look at the knight on f3. What can it take?'
    : 'Find the forcing move.';
}

function journeyBoard(journey: Journey, size: Accessor<number>) {
  return (
    <ChessPuzzleBoard
      mode="play"
      position={journey.position()}
      orientation="white"
      interactive={
        !journey.wrong() &&
        !journey.solved() &&
        journey.places.place().screen === 'play'
      }
      sound={false}
      syncKey={journey.revision()}
      onAction={journey.play}
      testId="chess-puzzle-journey"
      setup={null}
      hand={null}
      committed={[]}
      commitment={null}
      size={size()}
      animated={false}
      moveMs={0}
      marks={{
        wrong: journey.wrong() ? 'd5' : null,
        hint: journey.hint() ? 'f3' : null,
        solution: null,
      }}
      suggestions={[]}
      lastAction={journey.lastAction()}
    />
  );
}

export function ChessPuzzleJourney() {
  const journey = createJourney();
  const { wrong, solved, hint, step, places } = journey;
  return (
    <PuzzleStageScreenView
      {...PUZZLE_PLAY_STORY_ARGS}
      stage={solved() ? 'finished' : 'playing'}
      place={places.place()}
      onOpen={places.onOpen}
      onBack={places.onBack}
      line={storyLine({ count: pliesAfter(step()), awaiting: !solved() })}
      boardSizing="width"
      status={wrong() ? 'wrong' : solved() ? 'solved' : 'solving'}
      statusKind={wrong() ? 'failed' : solved() ? 'solved' : 'started'}
      hintStage={hint() ? 'highlight' : 'none'}
      coach={{ message: journeyCoach(journey) }}
      onHint={journey.showHint}
      onRetry={journey.retry}
      board={(size) => journeyBoard(journey, size)}
    />
  );
}
