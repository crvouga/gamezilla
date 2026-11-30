import { type Accessor, createMemo } from 'solid-js';
import { usePuzzleGame } from './puzzle-game-context';
import { usePuzzleFeedConfig } from './use-puzzle-feed-config';

export type PuzzleMoveWriting = {
  readonly notation: Accessor<string>;
  readonly format: (label: string) => string;
  readonly moveNumber: (before: string, plyIndex: number) => string | null;
};

export function usePuzzleMoveWriting(): PuzzleMoveWriting {
  const { client } = usePuzzleGame();
  const [config] = usePuzzleFeedConfig();
  const choices = client.notation?.choices ?? [];
  const notation = createMemo(() => {
    const stored = config().notation;
    return choices.includes(stored) ? stored : (choices[0] ?? '');
  });
  return {
    notation,
    format: (label) => client.notation?.format(label, notation()) ?? label,
    moveNumber: (before, plyIndex) =>
      client.notation?.moveNumber?.(before, plyIndex) ?? null,
  };
}
