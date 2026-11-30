import type { CatalogueSourceOffer } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import {
  admitCataloguePuzzle,
  type CatalogueRow,
  upsertCatalogueRows,
} from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import { puzzleNamespaceOf } from '@libs/game-puzzle-shared-ts/puzzle-namespace';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { parse } from 'csv-parse/sync';

/** What one part of a catalogue file did to the catalogue. */
export type CatalogueLoadCounts = {
  processed: number;
  inserted: number;
  updated: number;
  rejected: number;
  duplicates: number;
};

/** A part that is not the game's file at all: the load fails, saying why. */
export class CatalogueFileError extends Error {}

const MAX_RECORDS_PER_PART = 1000;

function records(
  csv: string,
  offer: CatalogueSourceOffer
): Record<string, string>[] {
  return parse(csv, {
    bom: true,
    skip_empty_lines: true,
    max_record_size: 16_000,
    columns(header: string[]) {
      if (!offer.source.acceptsHeader(header))
        throw new Error(
          `Choose a ${offer.source.name} CSV with its original header.`
        );
      return header;
    },
  });
}

/** The part's puzzles the game reads and the catalogue admits. */
function admittedRows(
  games: TurnGames,
  offer: CatalogueSourceOffer,
  parsed: readonly Record<string, string>[],
  counts: CatalogueLoadCounts
): CatalogueRow[] {
  const rows: CatalogueRow[] = [];
  for (const record of parsed) {
    const entry = offer.source.read(record);
    const admission =
      entry === null || puzzleNamespaceOf(entry.record.id) !== offer.namespace
        ? null
        : admitCataloguePuzzle(games, {
            record: entry.record,
            source: { url: entry.url, tags: entry.tags },
          });
    if (admission?.ok === true) rows.push(admission.row);
    else counts.rejected += 1;
  }
  return rows;
}

async function selectNovelRows(
  tx: SqlTx,
  rows: CatalogueRow[],
  counts: CatalogueLoadCounts
): Promise<CatalogueRow[]> {
  if (rows.length === 0) return [];
  const existing = await tx.query(sql<{
    id: string;
    position_key: string | null;
    deleted_at: unknown;
  }>`
    SELECT id, position_key, deleted_at FROM chess_puzzles
    WHERE id IN (${join(rows.map((row) => row.id))})
      OR position_key IN (${join(rows.map((row) => row.position_key))})
  `);
  const byId = new Map(existing.map((row) => [row.id, row]));
  const owners = new Map(
    existing
      .filter((row) => row.position_key !== null)
      .map((row) => [row.position_key, row.id])
  );
  const seen = new Set<string>();
  return rows.filter((row) => {
    const owner = owners.get(row.position_key);
    const prior = byId.get(row.id);
    if (
      seen.has(row.id) ||
      (owner !== undefined && owner !== row.id) ||
      (prior !== undefined && prior.deleted_at !== null)
    ) {
      counts.duplicates += 1;
      return false;
    }
    seen.add(row.id);
    owners.set(row.position_key, row.id);
    if (prior === undefined) counts.inserted += 1;
    else counts.updated += 1;
    return true;
  });
}

/**
 * Load one bounded part of a game's catalogue file: every record is read
 * by the game and admitted by the catalogue before the part's new and
 * refreshed puzzles are written at once. A puzzle the catalogue already
 * holds under another id, or withdrew, is a duplicate; a broken record is
 * counted, never written.
 */
export async function loadCataloguePart(
  tx: SqlTx,
  options: {
    readonly games: TurnGames;
    readonly offer: CatalogueSourceOffer;
    readonly csv: string;
  }
): Promise<CatalogueLoadCounts> {
  const counts: CatalogueLoadCounts = {
    processed: 0,
    inserted: 0,
    updated: 0,
    rejected: 0,
    duplicates: 0,
  };
  let parsed: Record<string, string>[];
  try {
    parsed = records(options.csv, options.offer);
  } catch (error) {
    throw new CatalogueFileError(
      error instanceof Error ? error.message : String(error)
    );
  }
  if (parsed.length > MAX_RECORDS_PER_PART)
    throw new CatalogueFileError('Puzzle source part has too many rows.');
  counts.processed = parsed.length;
  const admitted = admittedRows(options.games, options.offer, parsed, counts);
  const rows = await selectNovelRows(tx, admitted, counts);
  await upsertCatalogueRows(tx, rows);
  return counts;
}
