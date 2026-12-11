import { CoachLine } from '@pkgs/game-coach-client-ts/coach-line';
import { EvaluationGraph } from '@pkgs/game-coach-client-ts/evaluation-graph';
import {
  EXAMPLE_VERDICTS,
  exampleSides,
} from '@pkgs/game-coach-client-ts/fixtures/review-example-data';
import { ReviewReport } from '@pkgs/game-coach-client-ts/review-report';
import { COACH_MOODS, MOVE_GRADES } from '@pkgs/turn-game-shared-ts/game-coach';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';

const COMMENTS = {
  brilliant: 'Brilliant! Giving up the queen pays off.',
  great: 'A great find. The other moves were much weaker.',
  best: 'The knight on e5 was loose, and it falls.',
  excellent: 'Very close to the best.',
  good: 'Good to see the bishop off the back row.',
  book: 'The Ruy Lopez. White leans on the knight that guards e5.',
  forced: 'No choice there.',
  inaccuracy: 'A little passive. Re1 was stronger.',
  mistake: 'That gives back part of the lead. Better was d4.',
  miss: 'The door was open here, and it closes again. Nxe5 was the one to find.',
  blunder: 'Now nothing guards the queen on g6. Qf3 was stronger.',
} as const;

const FACES = {
  calm: 'Find your laziest piece and give it a better square.',
  pleased: 'That rook was loose, and you saw it.',
  delighted: 'Brilliant. You gave up the queen, and it works.',
  kind: 'You were winning at one point, so the hard part is already there.',
  curious: 'Their knight on e5 was free. Did you see it?',
  thinking: 'One move here attacks two things at once.',
  surprised: "They've left something loose. Can you find it?",
  concerned: 'That leaves your knight on e5 with nothing guarding it.',
  alarmed: "Careful: they're threatening checkmate. Deal with that first.",
} as const;

export default function CoachExample(): JSX.Element {
  const [ply, setPly] = createSignal(6);
  return (
    <ExampleRoot gap="xl">
      <ExampleSection title="A face for what it is saying">
        <For each={COACH_MOODS}>
          {(mood) => (
            <CoachLine
              message={FACES[mood]}
              mood={mood}
              speak={false}
              numberOfLines={1}
            />
          )}
        </For>
      </ExampleSection>
      <ExampleSection title="What the coach says about every kind of move">
        <For each={MOVE_GRADES}>
          {(grade) => (
            <CoachLine
              message={COMMENTS[grade]}
              move={{ label: 'Qg6', grade, score: '+0.8' }}
              speak={false}
              numberOfLines={1}
            />
          )}
        </For>
      </ExampleSection>
      <ExampleSection title="Thinking">
        <CoachLine message="" thinking speak={false} numberOfLines={1} />
      </ExampleSection>
      <ExampleSection title="How the game swung">
        <EvaluationGraph
          verdicts={EXAMPLE_VERDICTS}
          total={EXAMPLE_VERDICTS.length}
          ply={ply()}
          onSeek={setPly}
        />
        <EvaluationGraph
          verdicts={EXAMPLE_VERDICTS.slice(0, 8)}
          total={EXAMPLE_VERDICTS.length}
          ply={ply()}
          onSeek={setPly}
          size="sm"
        />
      </ExampleSection>
      <ExampleSection title="How each side played">
        <ReviewReport sides={exampleSides()} />
      </ExampleSection>
      <ExampleSection title="Every grade played">
        <ReviewReport sides={exampleSides()} grades="all" />
      </ExampleSection>
    </ExampleRoot>
  );
}
