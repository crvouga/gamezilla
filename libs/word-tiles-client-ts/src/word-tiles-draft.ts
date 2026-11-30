import {
  decodePosition,
  type WordTilesPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import type { LexiconState } from './use-word-tiles-lexicon';
import { type Candidate, newCandidate, rebase } from './word-tiles-candidate';
import { previewCandidate, type WordTilesPreview } from './word-tiles-preview';

export type WordTilesDraft = {
  readonly props: GameBoardProps;
  readonly position: Accessor<WordTilesPosition | null>;
  readonly candidate: Accessor<Candidate>;
  readonly update: (change: (candidate: Candidate) => Candidate) => void;
  readonly editable: Accessor<boolean>;
  readonly preview: Accessor<WordTilesPreview | null>;
  readonly lexicon: {
    readonly state: Accessor<LexiconState>;
    readonly retry: () => void;
  };
};

export function createWordTilesDraft(
  props: GameBoardProps,
  lexicon: WordTilesDraft['lexicon']
): WordTilesDraft {
  const position = createMemo(() => decodePosition(props.position));
  const [candidate, setCandidate] = createSignal(
    untrack(() => newCandidate(props.position, props.hand))
  );
  createEffect(
    () => [props.position, props.hand, props.syncKey] as const,
    ([shown, hand]) => {
      setCandidate((c) => rebase(c, shown, hand));
    }
  );
  const preview = createMemo(() => {
    const decoded = position();
    return decoded === null
      ? null
      : previewCandidate(decoded, candidate(), lexicon.state());
  });
  return {
    props,
    position,
    candidate,
    update: (change) => setCandidate(change),
    editable: () => props.hand !== null && position()?.ended === null,
    preview,
    lexicon,
  };
}
