import { PUZZLE_RATING_DEFAULT } from './rating';

export const PUZZLE_RATING_BAND_SIZE = 400;
export const PUZZLE_FEED_RATING_MIN = 400;
export const PUZZLE_FEED_RATING_MAX = 3000;
export const PUZZLE_FEED_RATING_DEFAULT = PUZZLE_RATING_DEFAULT;
export const PUZZLE_FEED_AUTO_OFFSET_MIN = -400;
export const PUZZLE_FEED_AUTO_OFFSET_MAX = 400;
export const PUZZLE_FEED_AUTO_OFFSET_STEP = 50;
export const PUZZLE_FEED_BAND_SPREAD = 1;
export const PUZZLE_POOL_BAND_ROW_LIMIT = 1500;
export const PUZZLE_POOL_NEAREST_ROW_LIMIT = 100;
export const PUZZLE_POOL_RATING_CEILING = 4000;

export const PUZZLE_FEED_MODES = ['auto', 'custom'] as const;

export type PuzzleFeedMode = (typeof PUZZLE_FEED_MODES)[number];

export const PUZZLE_FEED_HISTORY_FILTERS = [
  'any',
  'neverSeen',
  'seen',
  'failed',
] as const;

export type PuzzleFeedHistoryFilter =
  (typeof PUZZLE_FEED_HISTORY_FILTERS)[number];

export const PUZZLE_AUTO_ADVANCE = ['off', 'after1s', 'immediate'] as const;

export type PuzzleAutoAdvance = (typeof PUZZLE_AUTO_ADVANCE)[number];

export function puzzleAutoAdvanceDelayMs(
  setting: PuzzleAutoAdvance
): number | null {
  if (setting === 'after1s') return 1000;
  if (setting === 'immediate') return 0;
  return null;
}

function readAutoAdvance(value: unknown): PuzzleAutoAdvance {
  return value === 'after1s' || value === 'immediate' ? value : 'off';
}

const KEY_PATTERN = /^[A-Za-z0-9]{1,32}$/;

function readMoveNotation(value: unknown): string {
  return typeof value === 'string' && KEY_PATTERN.test(value) ? value : '';
}

export type PuzzleFeedConfig = {
  readonly mode: PuzzleFeedMode;
  readonly customRating: number;
  readonly autoOffset: number;
  readonly themes: readonly string[];
  readonly historyFilter: PuzzleFeedHistoryFilter;
  readonly autoAdvance: PuzzleAutoAdvance;
  readonly notation: string;
};

export const DEFAULT_PUZZLE_FEED_CONFIG: PuzzleFeedConfig = {
  mode: 'auto',
  customRating: PUZZLE_FEED_RATING_DEFAULT,
  autoOffset: 0,
  themes: [],
  historyFilter: 'neverSeen',
  autoAdvance: 'off',
  notation: '',
};

export function clampPuzzleFeedRating(rating: number): number {
  if (!Number.isFinite(rating)) return PUZZLE_FEED_RATING_DEFAULT;
  return Math.min(
    PUZZLE_FEED_RATING_MAX,
    Math.max(PUZZLE_FEED_RATING_MIN, Math.round(rating))
  );
}

export function clampPuzzleFeedAutoOffset(offset: number): number {
  if (!Number.isFinite(offset)) return 0;
  return Math.min(
    PUZZLE_FEED_AUTO_OFFSET_MAX,
    Math.max(PUZZLE_FEED_AUTO_OFFSET_MIN, Math.round(offset))
  );
}

function readFeedThemes(value: unknown): readonly string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || !KEY_PATTERN.test(item)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function readHistoryFilter(value: unknown): PuzzleFeedHistoryFilter {
  return isHistoryFilter(value) ? value : 'neverSeen';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isFeedMode(value: unknown): value is PuzzleFeedMode {
  return PUZZLE_FEED_MODES.some((mode) => mode === value);
}

function isHistoryFilter(value: unknown): value is PuzzleFeedHistoryFilter {
  return PUZZLE_FEED_HISTORY_FILTERS.some((filter) => filter === value);
}

function readOptionalAutoOffset(rawOffset: unknown): number | undefined {
  if (rawOffset === undefined) return 0;
  if (typeof rawOffset !== 'number' || !Number.isFinite(rawOffset)) {
    return undefined;
  }
  return clampPuzzleFeedAutoOffset(rawOffset);
}

function isOptionalThemeList(value: unknown): boolean {
  return value === undefined || Array.isArray(value);
}

function isOptionalHistoryFilter(value: unknown): boolean {
  return value === undefined || isHistoryFilter(value);
}

export function readPuzzleFeedConfig(
  value: unknown
): PuzzleFeedConfig | undefined {
  if (!isRecord(value)) return undefined;
  const mode = value['mode'];
  const customRating = value['customRating'];
  if (!isFeedMode(mode)) return undefined;
  if (typeof customRating !== 'number' || !Number.isFinite(customRating)) {
    return undefined;
  }
  const autoOffset = readOptionalAutoOffset(value['autoOffset']);
  if (autoOffset === undefined) return undefined;
  if (
    !isOptionalThemeList(value['themes']) ||
    !isOptionalHistoryFilter(value['historyFilter'])
  ) {
    return undefined;
  }
  return {
    mode,
    customRating,
    autoOffset,
    themes: readFeedThemes(value['themes']),
    historyFilter: readHistoryFilter(value['historyFilter']),
    autoAdvance: readAutoAdvance(value['autoAdvance']),
    notation: readMoveNotation(value['notation']),
  };
}

export function isPuzzleFeedConfig(value: unknown): value is PuzzleFeedConfig {
  return readPuzzleFeedConfig(value) !== undefined;
}

export function resolveEffectivePuzzleRating(args: {
  readonly config: PuzzleFeedConfig;
  readonly profileRating: number;
}): number {
  if (args.config.mode === 'custom') {
    return clampPuzzleFeedRating(args.config.customRating);
  }
  const base =
    args.profileRating > 0 ? args.profileRating : PUZZLE_FEED_RATING_DEFAULT;
  return clampPuzzleFeedRating(
    base + clampPuzzleFeedAutoOffset(args.config.autoOffset)
  );
}

export function puzzleSyncRatingBands(rating: number): readonly number[] {
  const centerBand = Math.floor(Math.max(0, rating) / PUZZLE_RATING_BAND_SIZE);
  const maxBand = Math.floor(
    PUZZLE_POOL_RATING_CEILING / PUZZLE_RATING_BAND_SIZE
  );
  const bands: number[] = [];
  for (
    let band = centerBand - PUZZLE_FEED_BAND_SPREAD;
    band <= centerBand + PUZZLE_FEED_BAND_SPREAD;
    band += 1
  ) {
    if (band >= 0 && band <= maxBand) bands.push(band);
  }
  return bands;
}

export type PuzzlePoolRange = {
  readonly ratingMin: number;
  readonly ratingMax: number;
};

export function puzzlePoolRangeForBand(band: number): PuzzlePoolRange {
  const ratingMin = Math.max(0, band) * PUZZLE_RATING_BAND_SIZE;
  return {
    ratingMin: Math.min(ratingMin, PUZZLE_POOL_RATING_CEILING),
    ratingMax: Math.min(
      ratingMin + PUZZLE_RATING_BAND_SIZE - 1,
      PUZZLE_POOL_RATING_CEILING
    ),
  };
}

export function puzzleNearestRating(rating: number): number {
  const band = puzzleSyncRatingBands(rating)[PUZZLE_FEED_BAND_SPREAD];
  const range = puzzlePoolRangeForBand(
    band ?? Math.floor(Math.max(0, rating) / PUZZLE_RATING_BAND_SIZE)
  );
  return Math.round((range.ratingMin + range.ratingMax) / 2);
}

export function puzzlePoolRangesForRating(
  rating: number
): readonly PuzzlePoolRange[] {
  return puzzleSyncRatingBands(rating).map(puzzlePoolRangeForBand);
}

export function puzzleFeedHasNarrowingFilters(
  config: PuzzleFeedConfig
): boolean {
  return config.historyFilter !== 'any' || config.themes.length > 0;
}

export function widenPuzzleFeedConfig(
  config: PuzzleFeedConfig
): PuzzleFeedConfig {
  return { ...config, historyFilter: 'any', themes: [] };
}

export function puzzleFeedConfigFingerprint(config: PuzzleFeedConfig): string {
  const themes = [...config.themes].sort().join(',');
  return [
    config.mode,
    String(config.customRating),
    String(config.autoOffset),
    themes,
    config.historyFilter,
  ].join('|');
}

export function encodePuzzleFeedConfig(config: PuzzleFeedConfig): string {
  return JSON.stringify({
    mode: config.mode,
    customRating: config.customRating,
    autoOffset: config.autoOffset,
    themes: [...config.themes],
    historyFilter: config.historyFilter,
    autoAdvance: config.autoAdvance,
    notation: config.notation,
  });
}

export function decodePuzzleFeedConfig(
  text: string
): PuzzleFeedConfig | undefined {
  try {
    return readPuzzleFeedConfig(JSON.parse(text));
  } catch {
    return undefined;
  }
}
