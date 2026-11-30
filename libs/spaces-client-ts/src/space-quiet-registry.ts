const marks = new Map<string, (quiet: boolean) => void>();
const notedQuiet = new Set<string>();

export function noteSpaceQuiet(clientId: string, quiet: boolean): void {
  if (quiet) notedQuiet.add(clientId);
  else notedQuiet.delete(clientId);
}

export function spaceClientIsQuiet(clientId: string): boolean {
  return notedQuiet.has(clientId);
}

export function registerSpaceQuiet(
  clientId: string,
  mark: (quiet: boolean) => void
): () => void {
  marks.set(clientId, mark);
  return () => {
    if (marks.get(clientId) === mark) marks.delete(clientId);
  };
}

export function markSpaceQuiet(clientId: string, quiet: boolean): void {
  const mark = marks.get(clientId);
  if (mark !== undefined) mark(quiet);
}
