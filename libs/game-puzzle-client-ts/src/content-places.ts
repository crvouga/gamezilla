import {
  defineScreenPlaces,
  stageShows,
} from '@pkgs/turn-game-client-ts/screen-places';

export type ContentSection = 'play' | 'build' | 'history';

export type ContentSubject =
  | { readonly kind: 'library' }
  | { readonly kind: 'builder'; readonly documentId: string }
  | {
      readonly kind: 'edition';
      readonly revisionId: string;
      readonly packRevisionId: string | null;
    }
  | { readonly kind: 'attempt'; readonly attemptId: string };

export type ContentStage =
  | ContentSection
  | Exclude<ContentSubject['kind'], 'library'>;

export type ContentPlayPlace = { readonly screen: 'packs' };

export type ContentBuildPlace = {
  readonly screen: 'creations' | 'playtests';
};

export type ContentHistoryPlace = { readonly screen: 'history' };

export type ContentBuilderPlace =
  | {
      readonly screen: 'board' | 'details' | 'publish' | 'copies';
    }
  | { readonly screen: 'preview'; readonly puzzleId: string | null };

export type ContentEditionPlace = { readonly screen: 'edition' };

export type ContentAttemptPlace = { readonly screen: 'attempt' | 'progress' };

export type ContentStagePlace = {
  readonly play: ContentPlayPlace;
  readonly build: ContentBuildPlace;
  readonly history: ContentHistoryPlace;
  readonly builder: ContentBuilderPlace;
  readonly edition: ContentEditionPlace;
  readonly attempt: ContentAttemptPlace;
};

export type ContentPlace = ContentStagePlace[ContentStage];

const HOME: { readonly [Stage in ContentStage]: ContentStagePlace[Stage] } = {
  play: { screen: 'packs' },
  build: { screen: 'creations' },
  history: { screen: 'history' },
  builder: { screen: 'board' },
  edition: { screen: 'edition' },
  attempt: { screen: 'attempt' },
};

const PLAIN_CONTENT_SCREENS: readonly string[] = [
  'packs',
  'creations',
  'playtests',
  'history',
  'board',
  'details',
  'publish',
  'copies',
  'edition',
  'attempt',
  'progress',
];

function isPreviewPlace(value: object): boolean {
  if (!('puzzleId' in value)) return false;
  return value.puzzleId === null || typeof value.puzzleId === 'string';
}

function isContentPlace(value: unknown): value is ContentPlace {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  const screen: unknown = value.screen;
  if (screen === 'preview') return isPreviewPlace(value);
  return typeof screen === 'string' && PLAIN_CONTENT_SCREENS.includes(screen);
}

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
  isPlace: isContentPlace,
});

export function contentStageOf(
  subject: ContentSubject,
  section: ContentSection
): ContentStage {
  return subject.kind === 'library' ? section : subject.kind;
}

function showsPlaceOf<Stage extends ContentStage>(
  stage: Stage,
  place: ContentPlace
): place is ContentStagePlace[Stage] {
  return stageShows(CONTENT_PLACES, stage, place);
}

export function contentPlaceOf<Stage extends ContentStage>(
  stage: Stage,
  place: ContentPlace
): ContentStagePlace[Stage] {
  return showsPlaceOf(stage, place) ? place : HOME[stage];
}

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

type StoredTrail = {
  readonly section: ContentSection;
  readonly trail: readonly ContentSubject[];
};

const LIBRARY_TRAIL: readonly ContentSubject[] = [{ kind: 'library' }];

export function encodeContentTrail(
  section: ContentSection,
  trail: readonly ContentSubject[]
): string | undefined {
  const opened = trail.filter((subject) => subject.kind !== 'library');
  return opened.length === 0
    ? undefined
    : JSON.stringify({ section, trail: opened } satisfies StoredTrail);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isSubject(entry: ContentSubject | null): entry is ContentSubject {
  return entry !== null;
}

function builderSubject(entry: Record<string, unknown>): ContentSubject | null {
  const documentId = entry['documentId'];
  if (entry['kind'] !== 'builder' || !isText(documentId)) return null;
  return { kind: 'builder', documentId };
}

function attemptSubject(entry: Record<string, unknown>): ContentSubject | null {
  const attemptId = entry['attemptId'];
  if (entry['kind'] !== 'attempt' || !isText(attemptId)) return null;
  return { kind: 'attempt', attemptId };
}

function editionSubject(entry: Record<string, unknown>): ContentSubject | null {
  const revisionId = entry['revisionId'];
  const packRevisionId = entry['packRevisionId'];
  if (
    entry['kind'] !== 'edition' ||
    !isText(revisionId) ||
    !(packRevisionId === null || isText(packRevisionId))
  )
    return null;
  return { kind: 'edition', revisionId, packRevisionId };
}

function subjectOf(value: unknown): ContentSubject | null {
  if (!isRecord(value)) return null;
  return (
    builderSubject(value) ?? attemptSubject(value) ?? editionSubject(value)
  );
}

function trailOf(stored: unknown): readonly ContentSubject[] {
  if (!Array.isArray(stored)) return LIBRARY_TRAIL;
  const subjects = stored.map(subjectOf);
  const opened = subjects.filter(isSubject);
  if (opened.length === 0 || opened.length !== subjects.length)
    return LIBRARY_TRAIL;
  return [...LIBRARY_TRAIL, ...opened];
}

function storedTrailFor(section: ContentSection, parsed: unknown): unknown {
  if (!isRecord(parsed) || parsed['section'] !== section) return undefined;
  return parsed['trail'];
}

export function decodeContentTrail(
  section: ContentSection,
  text: string | undefined
): readonly ContentSubject[] {
  if (text === undefined) return LIBRARY_TRAIL;
  try {
    return trailOf(storedTrailFor(section, JSON.parse(text)));
  } catch {
    return LIBRARY_TRAIL;
  }
}
