import { PuzzleSeedFastPath } from '@libs/chess-puzzle-server-ts/fast-path';
import { PuzzleIngestTally } from '@libs/chess-puzzle-server-ts/puzzle-ingest';
import type { CatalogueRow } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import { puzzleCatalogueTopic } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

import { HARNESS_CHESS_PUZZLES_WEB_CSV } from './chess-puzzles-web-fixture';

const BATCH_SIZE = 50;

type CsvScan = {
  readonly cells: readonly string[];
  readonly cur: string;
  readonly inQuotes: boolean;
  readonly pendingQuote: boolean;
};

const EMPTY_SCAN: CsvScan = {
  cells: [],
  cur: '',
  inQuotes: false,
  pendingQuote: false,
};

function scanUnquoted(scan: CsvScan, ch: string): CsvScan {
  if (ch === '"') return { ...scan, inQuotes: true };
  if (ch === ',') return { ...scan, cells: [...scan.cells, scan.cur], cur: '' };
  return { ...scan, cur: scan.cur + ch };
}

function scanCsvChar(scan: CsvScan, ch: string): CsvScan {
  if (scan.pendingQuote) {
    if (ch === '"')
      return { ...scan, cur: scan.cur + '"', pendingQuote: false };
    return scanUnquoted({ ...scan, inQuotes: false, pendingQuote: false }, ch);
  }
  if (!scan.inQuotes) return scanUnquoted(scan, ch);
  if (ch === '"') return { ...scan, pendingQuote: true };
  return { ...scan, cur: scan.cur + ch };
}

function splitCsvLine(line: string): string[] {
  const end = [...line].reduce(scanCsvChar, EMPTY_SCAN);
  return [...end.cells, end.cur];
}

/** Groups rows into consecutive batches of at most `size` rows each. */
function batchesOf<Row>(rows: readonly Row[], size: number): Row[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) =>
    rows.slice(index * size, (index + 1) * size)
  );
}

export function parseHarnessChessPuzzleCsv(
  text: string
): Record<string, string>[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const headerLine = lines[0];
  if (headerLine === undefined || headerLine.length === 0) return [];
  const headers = splitCsvLine(headerLine);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined || line.trim().length === 0) continue;
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      if (key === undefined) continue;
      row[key] = cells[c] ?? '';
    }
    rows.push(row);
  }
  return rows;
}

export type SeedHarnessChessPuzzlesWebArgs = {
  readonly sqlClient: SqlClient;
  readonly now: () => number;
  readonly createId: () => string;
  readonly notifySyncWake?: (args: {
    readonly topics: readonly string[];
    readonly tables?: readonly string[];
    readonly label: string;
  }) => Promise<void>;
};

export async function seedHarnessChessPuzzlesWeb(
  args: SeedHarnessChessPuzzlesWebArgs
): Promise<void> {
  const tally = new PuzzleIngestTally();
  const rows: CatalogueRow[] = [];
  for (const record of parseHarnessChessPuzzleCsv(
    HARNESS_CHESS_PUZZLES_WEB_CSV
  )) {
    const row = tally.accept(record);
    if (row !== null) rows.push(row);
  }
  const fastPath = new PuzzleSeedFastPath(args.sqlClient);
  for (const batch of batchesOf(rows, BATCH_SIZE)) {
    await fastPath.insertPuzzleTableRows(batch, {
      createId: args.createId,
      now: args.now,
    });
  }
  if (args.notifySyncWake !== undefined) {
    await args.notifySyncWake({
      topics: [puzzleCatalogueTopic()],
      tables: ['chess_puzzles'],
      label: 'seed-chess-puzzles',
    });
  }
}
