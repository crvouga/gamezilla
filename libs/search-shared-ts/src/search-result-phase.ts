export type SearchResultPhase =
  | 'needs-connection'
  | 'searching'
  | 'empty'
  | 'results';

export function searchResultPhase(input: {
  readonly searching: boolean;
  readonly needsConnection: boolean;
  readonly resultCount: number;
}): SearchResultPhase {
  if (input.searching) return 'searching';
  if (input.resultCount > 0) return 'results';
  if (input.needsConnection) return 'needs-connection';
  return 'empty';
}

export function peopleSearchShowsAnswer(input: {
  readonly loading: boolean;
  readonly empty: boolean;
  readonly needsConnection: boolean;
  readonly denied: boolean;
  readonly paintedRow: boolean;
}): boolean {
  if (input.loading) return false;
  return (
    input.empty || input.needsConnection || input.denied || input.paintedRow
  );
}
