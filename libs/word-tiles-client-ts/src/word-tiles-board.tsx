import { decodePosition } from '@libs/word-tiles-shared-ts/word-tiles-position';
import type { GameFrameBoardSession } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { useRandom } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { useWordTilesLexicon } from './use-word-tiles-lexicon';
import {
  createWordTilesSession,
  WordTilesBoardView,
} from './word-tiles-board-view';

function usePinnedLexicon(props: GameBoardProps) {
  return useWordTilesLexicon(
    () => decodePosition(props.position)?.lexicon ?? ''
  );
}

export function createWordTilesBoard(
  props: GameBoardProps
): Required<GameFrameBoardSession<JSX.Element>> {
  return createWordTilesSession(props, {
    lexicon: usePinnedLexicon(props),
    random: useRandom(),
  });
}

/**
 * The whole session as one board, for screens that show a game without
 * the frame around it (matched games, a game's history).
 */
export function WordTilesBoard(props: GameBoardProps): JSX.Element {
  const lexicon = usePinnedLexicon(props);
  const random = useRandom();
  return (
    <WordTilesBoardView
      {...props}
      lexicon={lexicon.state()}
      onRetryLexicon={lexicon.retry}
      random={random}
    />
  );
}
