import { CoachLine } from '@pkgs/game-coach-client-ts/coach-line';
import { EvaluationGraph } from '@pkgs/game-coach-client-ts/evaluation-graph';
import {
  EXAMPLE_VERDICTS,
  exampleSides,
} from '@pkgs/game-coach-client-ts/fixtures/review-example-data';
import { ReviewReport } from '@pkgs/game-coach-client-ts/review-report';
import { MOVE_GRADES } from '@pkgs/turn-game-shared-ts/game-coach';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';

const COMMENTS = {
  brilliant: 'Brilliant! Giving up the queen pays off.',
  great: 'Great move. Nothing else was nearly as good.',
  best: 'That wins the knight for free.',
  excellent: 'Very good. Everything stays under control.',
  good: 'A good, solid move.',
  book: 'This is the Ruy Lopez.',
  forced: 'The only legal move.',
  inaccuracy: 'Close, but a little passive. Re1 was stronger.',
  mistake: 'This gives back part of the advantage. The move was d4.',
  miss: 'The last move was a mistake, and this lets it go. Nxe5 was the one to find.',
  blunder: 'This leaves the queen on g6 undefended. Qf3 was stronger.',
} as const;

export default function CoachExample(): JSX.Element {
  const [ply, setPly] = createSignal(6);
  return (
    <ExampleRoot gap="xl">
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
