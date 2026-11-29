import {
  defineScreenPlaces,
  stageShows,
} from '@pkgs/turn-game-client-ts/screen-places';

/**
 * Which of the game's puzzle choices is open: playing the packs, building
 * your own, or looking back at what you played. Each is its own screen in
 * the game's menu and never shows another's lists.
 */
export type ContentSection = 'play' | 'build' | 'history';

/**
 * What a game's puzzles have open: the section's own list, the builder of
 * one document, one published edition (a pack's grid of puzzles), or one
 * saved attempt on its board. A person opens it (a row, a tile, a command);
 * nothing else changes it.
 */
export type ContentSubject =
  | { readonly kind: 'library' }
  | { readonly kind: 'builder'; readonly documentId: string }
  | {
      readonly kind: 'edition';
      readonly revisionId: string;
      /** The pack the edition was opened from; Back returns to it. */
      readonly packRevisionId: string | null;
    }
  | { readonly kind: 'attempt'; readonly attemptId: string };

/** Where the template stands: a section's list, or the kind of thing that is open. */
export type ContentStage =
  | ContentSection
  | Exclude<ContentSubject['kind'], 'library'>;

/** Play: the named packs (and puzzles on their own) to choose from. */
export type ContentPlayPlace = { readonly screen: 'packs' };

/** Build: the person's drafts and publications, and their playtests. */
export type ContentBuildPlace = {
  readonly screen: 'creations' | 'playtests';
};

/** History and stats: what the person solved and left unfinished. */
export type ContentHistoryPlace = { readonly screen: 'history' };

/**
 * The builder's small screens: the board (a pack's puzzles), which is the
 * builder itself, the details form, the preview (one of a pack's puzzles
 * when `puzzleId` is set), checking and publishing, and the kept copies.
 */
export type ContentBuilderPlace =
  | {
      readonly screen: 'board' | 'details' | 'publish' | 'copies';
    }
  | { readonly screen: 'preview'; readonly puzzleId: string | null };

/** A published edition is one screen. */
export type ContentEditionPlace = { readonly screen: 'edition' };

/** An attempt's small screens: the board, and where the attempt stands. */
export type ContentAttemptPlace = { readonly screen: 'attempt' | 'progress' };

/** The places of each stage. */
export type ContentStagePlace = {
  readonly play: ContentPlayPlace;
  readonly build: ContentBuildPlace;
  readonly history: ContentHistoryPlace;
  readonly builder: ContentBuilderPlace;
  readonly edition: ContentEditionPlace;
  readonly attempt: ContentAttemptPlace;
};

export type ContentPlace = ContentStagePlace[ContentStage];

/** Every stage opens on its own list or board: the builder on its board. */
const HOME: { readonly [Stage in ContentStage]: ContentStagePlace[Stage] } = {
  play: { screen: 'packs' },
  build: { screen: 'creations' },
  history: { screen: 'history' },
  builder: { screen: 'board' },
  edition: { screen: 'edition' },
  attempt: { screen: 'attempt' },
};

/**
 * The puzzle template's places. A pack's previewed puzzle leads back to
 * the pack's preview, everything else to its stage's home.
 */
export const CONTENT_PLACES = defineScreenPlaces<ContentStage, ContentPlace>({
  home: HOME,
  screens: {
    play: ['packs'],
    build: ['creations', 'playtests'],
    history: ['history'],
    builder: ['board', 'details', 'preview', 'publish', 'copies'],
    edition: ['edition'],
    attempt: ['attempt', 'progress'],
  },
  parent: (place) =>
    place.screen === 'preview' && place.puzzleId !== null
      ? { screen: 'preview', puzzleId: null }
      : null,
});

/** The stage a subject puts the template in: a section's list, or what is open. */
export function contentStageOf(
  subject: ContentSubject,
  section: ContentSection
): ContentStage {
  return subject.kind === 'library' ? section : subject.kind;
}

/**
 * `place` as one of `stage`'s own places: itself when the stage shows it,
 * the stage's home otherwise, so a stage's view never draws another's.
 */
export function contentPlaceOf<Stage extends ContentStage>(
  stage: Stage,
  place: ContentPlace
): ContentStagePlace[Stage] {
  return stageShows(CONTENT_PLACES, stage, place)
    ? (place as ContentStagePlace[Stage])
    : HOME[stage];
}

/** Two subjects open the same thing. */
export function sameContentSubject(
  a: ContentSubject,
  b: ContentSubject
): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'builder' && b.kind === 'builder')
    return a.documentId === b.documentId;
  if (a.kind === 'attempt' && b.kind === 'attempt')
    return a.attemptId === b.attemptId;
  if (a.kind === 'edition' && b.kind === 'edition')
    return a.revisionId === b.revisionId;
  return true;
}

/**
 * What is open after opening `next` over `trail` (the subjects opened so
 * far, the section's list first): the section's list clears the trail; a
 * subject already on it goes back to it; another puzzle opened from a
 * puzzle's board replaces it, so Back from it returns to the pack; anything
 * else is opened over what is open.
 */
export function openContentSubject(
  trail: readonly ContentSubject[],
  next: ContentSubject
): readonly ContentSubject[] {
  const root: ContentSubject = { kind: 'library' };
  if (next.kind === 'library') return [root];
  const index = trail.findIndex((entry) => sameContentSubject(entry, next));
  if (index >= 0) return [...trail.slice(0, index), next];
  const top = trail.at(-1);
  if (top?.kind === 'attempt' && next.kind === 'attempt')
    return [...trail.slice(0, -1), next];
  return [...trail, next];
}
