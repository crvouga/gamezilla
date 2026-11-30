export const PUZZLE_LINK_ROUTE = '/chess/puzzle/:puzzleId';

export const LINKED_PUZZLE_PARAM = 'puzzle';

export function puzzleLinkPath(puzzleId: string): string {
  return `/chess/puzzle/${encodeURIComponent(puzzleId)}`;
}

export function puzzleLink(origin: string | null, puzzleId: string): string {
  return `${origin ?? ''}${puzzleLinkPath(puzzleId)}`;
}

export function puzzleIdOfLink(link: string): string | null {
  const match = /\/chess\/puzzle\/([^/?#]+)/.exec(link);
  const encoded = match?.[1];
  if (encoded === undefined) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

export function puzzleIdOfRouteParam(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return '';
  }
}

export function puzzleLinkPathOf(link: string): string | null {
  const puzzleId = puzzleIdOfLink(link);
  return puzzleId === null ? null : puzzleLinkPath(puzzleId);
}
