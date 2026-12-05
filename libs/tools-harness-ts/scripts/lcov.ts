import { relative, resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

export type FileCoverage = {
  readonly lines: Map<number, number>;
  readonly branches: Map<string, number>;
  functionsFound: number;
  functionsHit: number;
  branchesFound: number;
  branchesHit: number;
};

export type LcovRecord = {
  readonly path: string;
  readonly coverage: FileCoverage;
};

export type CoverageCounts = {
  readonly found: number;
  readonly hit: number;
};

function createFileCoverage(): FileCoverage {
  return {
    lines: new Map(),
    branches: new Map(),
    functionsFound: 0,
    functionsHit: 0,
    branchesFound: 0,
    branchesHit: 0,
  };
}

function parseNumber(text: string): number | undefined {
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

type LcovParser = {
  current: FileCoverage | undefined;
  currentPath: string;
  readonly records: LcovRecord[];
};

function closeRecord(parser: LcovParser, baseDir: string): void {
  if (parser.current !== undefined && parser.currentPath !== '') {
    parser.records.push({
      path: resolve(baseDir, parser.currentPath),
      coverage: parser.current,
    });
  }
  parser.current = undefined;
  parser.currentPath = '';
}

function recordLineHits(coverage: FileCoverage, detail: string): void {
  const [numberText, hitsText] = detail.split(',');
  const number = parseNumber(numberText ?? '');
  const hits = parseNumber(hitsText ?? '');
  if (number !== undefined && hits !== undefined) {
    coverage.lines.set(number, Math.max(coverage.lines.get(number) ?? 0, hits));
  }
}

function recordBranchHits(coverage: FileCoverage, detail: string): void {
  const [line, block, branch, taken] = detail.split(',');
  if (line === undefined || block === undefined || branch === undefined) return;
  const id = `${line},${block},${branch}`;
  const hits = parseNumber(taken ?? '-') ?? 0;
  coverage.branches.set(id, Math.max(coverage.branches.get(id) ?? 0, hits));
}

type CountField =
  | 'functionsFound'
  | 'functionsHit'
  | 'branchesFound'
  | 'branchesHit';

const COUNT_FIELDS: ReadonlyMap<string, CountField> = new Map<
  string,
  CountField
>([
  ['FNF', 'functionsFound'],
  ['FNH', 'functionsHit'],
  ['BRF', 'branchesFound'],
  ['BRH', 'branchesHit'],
]);

function applyDetailLine(coverage: FileCoverage, line: string): void {
  const separator = line.indexOf(':');
  if (separator === -1) return;
  const kind = line.slice(0, separator);
  const detail = line.slice(separator + 1);
  if (kind === 'DA') return recordLineHits(coverage, detail);
  if (kind === 'BRDA') return recordBranchHits(coverage, detail);
  const field = COUNT_FIELDS.get(kind);
  if (field !== undefined) {
    coverage[field] = Math.max(coverage[field], parseNumber(detail) ?? 0);
  }
}

function applyLcovLine(
  parser: LcovParser,
  baseDir: string,
  line: string
): void {
  if (line === 'end_of_record') {
    closeRecord(parser, baseDir);
  } else if (line.startsWith('SF:')) {
    parser.current = createFileCoverage();
    parser.currentPath = line.slice(3).trim();
  } else if (parser.current !== undefined) {
    applyDetailLine(parser.current, line);
  }
}

export function parseLcov(text: string, baseDir: string): LcovRecord[] {
  const parser: LcovParser = {
    current: undefined,
    currentPath: '',
    records: [],
  };
  for (const line of text.split('\n')) applyLcovLine(parser, baseDir, line);
  return parser.records;
}

function mergeHits<Key>(
  into: Map<Key, number>,
  from: ReadonlyMap<Key, number>
): void {
  for (const [id, hits] of from) {
    into.set(id, Math.max(into.get(id) ?? 0, hits));
  }
}

export function mergeInto(
  index: Map<string, FileCoverage>,
  record: LcovRecord
): void {
  const existing = index.get(record.path);
  if (existing === undefined) {
    index.set(record.path, record.coverage);
    return;
  }
  mergeHits(existing.lines, record.coverage.lines);
  mergeHits(existing.branches, record.coverage.branches);
  existing.functionsFound = Math.max(
    existing.functionsFound,
    record.coverage.functionsFound
  );
  existing.functionsHit = Math.max(
    existing.functionsHit,
    record.coverage.functionsHit
  );
  existing.branchesFound = Math.max(
    existing.branchesFound,
    record.coverage.branchesFound
  );
  existing.branchesHit = Math.max(
    existing.branchesHit,
    record.coverage.branchesHit
  );
}

function countHits(hits: ReadonlyMap<number | string, number>): CoverageCounts {
  let hit = 0;
  for (const count of hits.values()) {
    if (count > 0) hit += 1;
  }
  return { found: hits.size, hit };
}

export function countLines(coverage: FileCoverage | undefined): CoverageCounts {
  return coverage === undefined
    ? { found: 0, hit: 0 }
    : countHits(coverage.lines);
}

export function countFunctions(
  coverage: FileCoverage | undefined
): CoverageCounts {
  if (coverage === undefined) return { found: 0, hit: 0 };
  return { found: coverage.functionsFound, hit: coverage.functionsHit };
}

export function countBranches(
  coverage: FileCoverage | undefined
): CoverageCounts {
  if (coverage === undefined) return { found: 0, hit: 0 };
  const branches = countHits(coverage.branches);
  return {
    found: Math.max(branches.found, coverage.branchesFound),
    hit: Math.max(branches.hit, coverage.branchesHit),
  };
}

export function isReached(coverage: FileCoverage | undefined): boolean {
  if (coverage === undefined) return false;
  for (const hits of coverage.lines.values()) {
    if (hits > 0) return true;
  }
  return false;
}

function formatHits(hits: ReadonlyMap<number, number>): string {
  const lines: string[] = [];
  for (const number of [...hits.keys()].sort((a, b) => a - b)) {
    lines.push(`DA:${String(number)},${String(hits.get(number) ?? 0)}`);
  }
  return lines.join('\n');
}

function formatBranches(coverage: FileCoverage): string[] {
  const branches = countBranches(coverage);
  if (branches.found === 0) return [];
  const records = [...coverage.branches.keys()]
    .sort()
    .map((id) => `BRDA:${id},${String(coverage.branches.get(id) ?? 0)}`);
  return [
    ...records,
    `BRF:${String(branches.found)}`,
    `BRH:${String(branches.hit)}`,
  ];
}

export function formatLcov(
  index: ReadonlyMap<string, FileCoverage>,
  repoRoot: string
): string {
  const blocks: string[] = [];
  for (const path of [...index.keys()].sort()) {
    const coverage = index.get(path);
    if (coverage === undefined) continue;
    const lines = countLines(coverage);
    const functions = countFunctions(coverage);
    blocks.push(
      [
        'TN:',
        `SF:${slashPath(relative(repoRoot, path))}`,
        `FNF:${String(functions.found)}`,
        `FNH:${String(functions.hit)}`,
        ...formatBranches(coverage),
        formatHits(coverage.lines),
        `LF:${String(lines.found)}`,
        `LH:${String(lines.hit)}`,
        'end_of_record',
      ].join('\n')
    );
  }
  return `${blocks.join('\n')}\n`;
}
