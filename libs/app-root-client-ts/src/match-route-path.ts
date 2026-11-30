import type { AppRouteEntry } from './route-table';

function splitSegments(path: string): string[] {
  return path.split('/').filter((segment) => segment.length > 0);
}

export function routePatternMatches(
  pattern: string,
  pathname: string
): boolean {
  const expected = splitSegments(pattern);
  const actual = splitSegments(pathname);
  if (expected.length !== actual.length) return false;
  return expected.every((segment, index) => {
    const value = actual[index];
    if (value === undefined) return false;
    return segment.startsWith(':') ? value.length > 0 : segment === value;
  });
}

export function matchAppRoute(
  table: readonly AppRouteEntry[],
  pathname: string
): AppRouteEntry | null {
  return (
    table.find((entry) => routePatternMatches(entry.path, pathname)) ?? null
  );
}
