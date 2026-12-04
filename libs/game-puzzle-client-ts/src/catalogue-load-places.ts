import { defineScreenPlaces } from '@pkgs/turn-game-client-ts/screen-places';

export type CatalogueLoadJobStatus =
  | 'adding'
  | 'finished'
  | 'failed'
  | 'stopped';

export type CatalogueLoadStage =
  | 'denied'
  | 'ready'
  | 'saving'
  | 'loading'
  | 'finished'
  | 'failed'
  | 'stopped';

export type CatalogueLoadPlace =
  | { readonly screen: 'status' }
  | { readonly screen: 'load' }
  | { readonly screen: 'source' };

const STATUS: CatalogueLoadPlace = { screen: 'status' };
const LOAD: CatalogueLoadPlace = { screen: 'load' };
const SOURCE: CatalogueLoadPlace = { screen: 'source' };
const OPEN = ['load', 'source'] as const;

function isCatalogueLoadPlace(value: unknown): value is CatalogueLoadPlace {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  const screen: unknown = value.screen;
  return screen === 'status' || screen === 'load' || screen === 'source';
}

export const CATALOGUE_LOAD_PLACES = defineScreenPlaces<
  CatalogueLoadStage,
  CatalogueLoadPlace
>({
  home: {
    denied: STATUS,
    ready: LOAD,
    saving: SOURCE,
    loading: LOAD,
    finished: LOAD,
    failed: LOAD,
    stopped: LOAD,
  },
  screens: {
    denied: ['status'],
    ready: OPEN,
    saving: ['source'],
    loading: OPEN,
    finished: OPEN,
    failed: OPEN,
    stopped: OPEN,
  },
  parent: (place) => (place.screen === 'source' ? LOAD : null),
  isPlace: isCatalogueLoadPlace,
});

export type CatalogueLoadStageFacts = {
  readonly allowed: boolean;
  readonly uploading: boolean;
  readonly job: CatalogueLoadJobStatus | null;
};

export function catalogueLoadStage(
  facts: CatalogueLoadStageFacts
): CatalogueLoadStage {
  if (!facts.allowed) return 'denied';
  if (facts.uploading) return 'saving';
  if (facts.job === 'adding') return 'loading';
  return facts.job ?? 'ready';
}

export type CatalogueLoadLink = 'offline' | 'connecting' | 'live';

export function catalogueLoadLink(facts: {
  readonly online: boolean;
  readonly ready: boolean;
}): CatalogueLoadLink {
  if (!facts.online) return 'offline';
  return facts.ready ? 'live' : 'connecting';
}

export type CatalogueSourceStatus =
  | 'unknown'
  | 'checking'
  | 'check-failed'
  | 'missing'
  | 'chosen'
  | 'uploading'
  | 'saved';

export type CatalogueSourceFacts = {
  readonly known: boolean;
  readonly checking: boolean;
  readonly failed: boolean;
  readonly saved: boolean;
  readonly chosen: boolean;
  readonly uploading: boolean;
};

export function catalogueSourceStatus(
  facts: CatalogueSourceFacts
): CatalogueSourceStatus {
  if (facts.uploading) return 'uploading';
  if (facts.checking) return 'checking';
  if (facts.failed) return 'check-failed';
  if (!facts.known) return 'unknown';
  if (facts.saved) return 'saved';
  return facts.chosen ? 'chosen' : 'missing';
}

export type CatalogueStartBlock =
  | 'offline'
  | 'checking'
  | 'no-source'
  | 'connecting';

export type CatalogueLoadCommand =
  | { readonly kind: 'start'; readonly blocked: CatalogueStartBlock | null }
  | { readonly kind: 'stop'; readonly blocked: 'offline' | null };

export function catalogueLoadCommand(facts: {
  readonly stage: CatalogueLoadStage;
  readonly link: CatalogueLoadLink;
  readonly source: CatalogueSourceStatus;
  readonly saved: boolean;
}): CatalogueLoadCommand {
  const offline = facts.link === 'offline';
  if (facts.stage === 'loading')
    return { kind: 'stop', blocked: offline ? 'offline' : null };
  if (offline) return { kind: 'start', blocked: 'offline' };
  if (facts.source === 'checking')
    return { kind: 'start', blocked: 'checking' };
  if (!facts.saved) return { kind: 'start', blocked: 'no-source' };
  if (facts.link === 'connecting')
    return { kind: 'start', blocked: 'connecting' };
  return { kind: 'start', blocked: null };
}
