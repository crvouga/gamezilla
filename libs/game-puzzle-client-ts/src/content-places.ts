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

export function contentStageOf(
  subject: ContentSubject,
  section: ContentSection
): ContentStage {
  return subject.kind === 'library' ? section : subject.kind;
}

export function contentPlaceOf<Stage extends ContentStage>(
  stage: Stage,
  place: ContentPlace
): ContentStagePlace[Stage] {
  return stageShows(CONTENT_PLACES, stage, place)
    ? (place as ContentStagePlace[Stage])
    : HOME[stage];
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

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function subjectOf(value: unknown): ContentSubject | null {
  if (typeof value !== 'object' || value === null) return null;
  const entry = value as Record<string, unknown>;
  if (entry['kind'] === 'builder' && isText(entry['documentId']))
    return { kind: 'builder', documentId: entry['documentId'] };
  if (entry['kind'] === 'attempt' && isText(entry['attemptId']))
    return { kind: 'attempt', attemptId: entry['attemptId'] };
  if (
    entry['kind'] === 'edition' &&
    isText(entry['revisionId']) &&
    (entry['packRevisionId'] === null || isText(entry['packRevisionId']))
  )
    return {
      kind: 'edition',
      revisionId: entry['revisionId'],
      packRevisionId: entry['packRevisionId'],
    };
  return null;
}

export function decodeContentTrail(
  section: ContentSection,
  text: string | undefined
): readonly ContentSubject[] {
  if (text === undefined) return LIBRARY_TRAIL;
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      (parsed as Record<string, unknown>)['section'] !== section
    )
      return LIBRARY_TRAIL;
    const stored = (parsed as Record<string, unknown>)['trail'];
    if (!Array.isArray(stored)) return LIBRARY_TRAIL;
    const subjects = stored.map(subjectOf);
    return subjects.length === 0 || subjects.some((entry) => entry === null)
      ? LIBRARY_TRAIL
      : [...LIBRARY_TRAIL, ...(subjects as ContentSubject[])];
  } catch {
    return LIBRARY_TRAIL;
  }
}
