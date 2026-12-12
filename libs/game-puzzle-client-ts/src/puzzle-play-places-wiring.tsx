import {
  DefineBackButton,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { useGameScreen } from '@libs/spaces-client-ts/use-game-screen';
import { t } from '@lingui/core/macro';
import { placeBehind } from '@pkgs/turn-game-client-ts/screen-places';
import {
  type ScreenPlaceNavigation,
  useScreenPlace,
} from '@pkgs/turn-game-client-ts/use-screen-place';
import { useNavigationState } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, onCleanup, untrack } from 'solid-js';
import {
  isPuzzleFeedPlace,
  PUZZLE_PLAY_PLACES,
  type PuzzlePlayPlace,
  type PuzzlePlayStage,
} from './puzzle-play-places';
import type {
  PuzzleFeedSettingsModel,
  PuzzleLineModel,
  PuzzleResultModel,
} from './puzzle-play-screen-model';
import { usePuzzleFeedSettings } from './use-puzzle-feed-settings';

const noop = (): void => {};

const PLAY_PLACE_KEY = 'puzzle-play-place';

export const NO_PUZZLE_LINE: PuzzleLineModel = {
  plies: [],
  selectedSolveIdx: 0,
  interactive: false,
  awaiting: false,
  writing: {
    notation: () => '',
    format: (label) => label,
    moveNumber: () => null,
  },
  nav: { canGoBack: false, canGoForward: false, onNavigate: noop },
  onSeek: noop,
};

export const NO_PUZZLE_RESULT: PuzzleResultModel = {
  completion: null,
  displayRating: 0,
  provisional: false,
  puzzleRating: 0,
  themes: [],
};

export type PuzzlePlayPlacesWiring = {
  readonly stage: Accessor<PuzzlePlayStage>;
  readonly nav: ScreenPlaceNavigation<PuzzlePlayPlace>;
  readonly back: () => void;
  readonly feed: Accessor<PuzzleFeedSettingsModel>;
};

export function usePuzzlePlayPlaces(args: {
  readonly stage: Accessor<PuzzlePlayStage>;
  readonly leave: () => void;
  readonly onFeedConfigApplied: () => void;
}): PuzzlePlayPlacesWiring {
  const nav = useScreenPlace(
    PUZZLE_PLAY_PLACES,
    args.stage,
    useNavigationState(PLAY_PLACE_KEY)
  );
  const editing = createMemo(() => isPuzzleFeedPlace(nav.place()));
  const feed = usePuzzleFeedSettings({
    editing,
    onApplied: args.onFeedConfigApplied,
    onClose: nav.home,
  });
  const back = (): void => {
    if (!nav.back()) args.leave();
  };
  return { stage: args.stage, nav, back, feed };
}

export function useForgetPlayPlaceOnLeave(): void {
  const store = useNavigationState(PLAY_PLACE_KEY);
  const gameScreen = useGameScreen();
  const shown = untrack(gameScreen.screen);
  onCleanup(() => {
    if (untrack(gameScreen.screen) !== shown) store.set(undefined);
  });
}

/**
 * The template's one back control: a step back through the places, named
 * for where it leads; from the stage's home, out to the game's choices.
 */
export function PuzzlePlaceBack(props: {
  readonly places: PuzzlePlayPlacesWiring;
}): JSX.Element {
  const choices = useGameChoicesName();
  const label = (): string | undefined => {
    const behind = placeBehind(
      PUZZLE_PLAY_PLACES,
      props.places.stage(),
      props.places.nav.place()
    );
    if (behind === null) return choices();
    return behind.screen === 'feed' ? t`Puzzle settings` : t`Puzzles`;
  };
  return <DefineBackButton onPress={props.places.back} label={label()} />;
}
