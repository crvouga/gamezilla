import { present } from '@pkgs/assert-root-shared-ts/present';
// @io-wall-ok locale
export type CompletionCandidate = {
  readonly label: string;
  readonly kind: 'keyword' | 'table' | 'column';
};

export type CompletionResult = {
  readonly candidates: readonly CompletionCandidate[];
  readonly replaceStart: number;
  readonly replaceEnd: number;
};

export type CompletionCatalog = {
  readonly keywords: readonly string[];
  readonly tables: readonly string[];
  readonly columns: readonly string[];
};

export function completeAt(
  src: string,
  caret: number,
  catalog: CompletionCatalog
): CompletionResult | null {
  const end = clamp(caret, 0, src.length);
  const start = wordStart(src, end);
  const prefix = src.slice(start, end);
  if (prefix.length === 0) return null;
  const lower = prefix.toLowerCase();
  const candidates: CompletionCandidate[] = [];
  pushMatches(candidates, catalog.keywords, lower, 'keyword');
  pushMatches(candidates, catalog.tables, lower, 'table');
  pushMatches(candidates, catalog.columns, lower, 'column');
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.label.localeCompare(b.label));
  return {
    candidates: candidates.slice(0, 40),
    replaceStart: start,
    replaceEnd: end,
  };
}

export function applyCompletion(
  src: string,
  result: CompletionResult,
  label: string
): { readonly next: string; readonly caret: number } {
  const next =
    src.slice(0, result.replaceStart) + label + src.slice(result.replaceEnd);
  return { next, caret: result.replaceStart + label.length };
}

function pushMatches(
  out: CompletionCandidate[],
  items: readonly string[],
  prefix: string,
  kind: CompletionCandidate['kind']
): void {
  for (const item of items) {
    if (item.toLowerCase().startsWith(prefix)) {
      out.push({ label: item, kind });
    }
  }
}

function wordStart(src: string, end: number): number {
  for (let back = 1; back <= end; back++) {
    const index = end - back;
    if (!isWordChar(present(src[index], 'src[index]'))) return index + 1;
  }
  return 0;
}

function isWordChar(ch: string): boolean {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= '0' && ch <= '9') ||
    ch === '_' ||
    ch === '$'
  );
}

function clamp(n: number, min: number, max: number): number {
  if (n < min) return min;
  if (n > max) return max;
  return n;
}
