import {
  DEFAULT_PUZZLE_FEED_CONFIG,
  type PuzzleFeedConfig,
  resolveEffectivePuzzleRating,
} from '@libs/game-puzzle-shared-ts/feed-config';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import { createEffect, createMemo, createSignal, untrack } from 'solid-js';
import { fn } from 'storybook/test';
import {
  PUZZLE_PLAY_PLACES,
  type PuzzlePlayPlace,
  type PuzzlePlayStage,
} from './puzzle-play-places';
import type { PuzzleFeedSettingsModel } from './puzzle-play-screen-model';

const STORY_THEMES = [
  'mate',
  'mateIn2',
  'opening',
  'sacrifice',
  'fork',
  'pin',
  'skewer',
  'discoveredAttack',
  'endgame',
  'middlegame',
] as const;

const STORY_THEME_LABELS: Readonly<Record<string, string>> = {
  mate: 'Checkmate',
  mateIn2: 'Mate in 2',
  opening: 'Opening',
  sacrifice: 'Sacrifice',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discoveredAttack: 'Discovered attack',
  endgame: 'Endgame',
  middlegame: 'Middlegame',
  kingsideAttack: 'Kingside attack',
  veryLong: 'Very long',
};

export const STORY_FEED: PuzzleFeedSettingsModel = {
  status: 'ready',
  saved: DEFAULT_PUZZLE_FEED_CONFIG,
  savedReady: true,
  savedTarget: 1500,
  draft: DEFAULT_PUZZLE_FEED_CONFIG,
  draftTarget: 1500,
  profileRating: 1500,
  matched: 1240,
  total: 3000,
  themes: {
    choices: STORY_THEMES,
    label: (theme) => STORY_THEME_LABELS[theme] ?? theme,
  },
  onChange: fn(),
  onDone: fn(),
};

export function useStoryPuzzlePlaces(args: {
  readonly stage: () => PuzzlePlayStage;
  readonly place: () => PuzzlePlayPlace;
  readonly onOpen: (place: PuzzlePlayPlace) => void;
  readonly onBack: () => void;
}): {
  readonly place: () => PuzzlePlayPlace;
  readonly onOpen: (place: PuzzlePlayPlace) => void;
  readonly onBack: () => void;
  readonly home: () => void;
} {
  const nav = useScreenPlace(PUZZLE_PLAY_PLACES, args.stage);
  createEffect(args.place, (place) => {
    untrack(() => nav.open(place));
  });
  return {
    place: nav.place,
    onOpen: (place) => {
      args.onOpen(place);
      nav.open(place);
    },
    onBack: () => {
      args.onBack();
      nav.back();
    },
    home: nav.home,
  };
}

export function useStoryFeedSettings(
  feed: () => PuzzleFeedSettingsModel,
  home: () => void
): () => PuzzleFeedSettingsModel {
  const [edit, setEdit] = createSignal<Partial<PuzzleFeedConfig>>({});
  const [saved, setSaved] = createSignal<Partial<PuzzleFeedConfig>>({});
  return createMemo<PuzzleFeedSettingsModel>(() => {
    const draft = { ...feed().draft, ...saved(), ...edit() };
    return {
      ...feed(),
      saved: { ...feed().saved, ...saved() },
      draft,
      draftTarget: resolveEffectivePuzzleRating({
        config: draft,
        profileRating: feed().profileRating,
      }),
      onChange: (patch) => {
        feed().onChange(patch);
        setEdit((current) => ({ ...current, ...patch }));
      },
      onDone: () => {
        feed().onDone();
        setSaved((current) => ({ ...current, ...edit() }));
        setEdit({});
        home();
      },
    };
  });
}
