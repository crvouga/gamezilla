import { platformEditions } from '@libs/game-puzzle-shared-ts/bundled-content';
import { decodePackDefinition } from '@libs/game-puzzle-shared-ts/content-pack';
import { PLATFORM_PACK_LIMIT } from '@libs/game-puzzle-shared-ts/content-queries';
import { puzzleContentTopic } from '@libs/game-puzzle-shared-ts/content-topic-map';
import type {
  ContentDocument,
  ContentRevision,
} from '@libs/game-puzzle-shared-ts/content-types';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, type RawValue } from '@pkgs/sql-root-shared-ts/sql';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import type { BundledPuzzlePack } from '@pkgs/turn-game-shared-ts/puzzle-content';

/** The packs one game publishes, with the rules version they are played under. */
export type PlatformPackSet = {
  readonly gameId: string;
  readonly rulesVersion: number;
  readonly packs: readonly BundledPuzzlePack[];
};

export type PlatformPackPorts = {
  readonly clock: Clock;
  readonly logger: Logger;
  /** Null from a release script, which cannot reach the live-update hub. */
  readonly pubsub: PubSub | null;
};

export type PlatformPackSummary = {
  readonly gameId: string;
  readonly packs: number;
  readonly puzzles: number;
  /** Editions whose current publication moved to a new revision. */
  readonly replaced: number;
};

/**
 * Packs list in the order they were published: each one's publication time is
 * this instant plus its position, so appending a pack never reorders the rest.
 */
const PUBLISHED_EPOCH_MS = Date.UTC(2026, 0, 1);
const ROWS_PER_STATEMENT = 400;
export const PLATFORM_TABLES = [
  'puzzle_content_documents',
  'puzzle_content_revisions',
  'puzzle_content_publications',
  'puzzle_content_pack_items',
] as const;

type Stored = {
  readonly id: string;
  readonly published_revision_id: string;
  readonly publication_count: number;
};

type Plan = {
  readonly documents: readonly (readonly [ContentDocument, number])[];
  readonly revisions: readonly ContentRevision[];
  readonly items: readonly (readonly RawValue[])[];
  readonly packs: number;
  readonly puzzles: number;
  readonly replaced: number;
};

function chunks<T>(rows: readonly T[]): readonly (readonly T[])[] {
  const out: T[][] = [];
  for (let start = 0; start < rows.length; start += ROWS_PER_STATEMENT)
    out.push(rows.slice(start, start + ROWS_PER_STATEMENT));
  return out;
}

/**
 * Writes the packs the platform publishes into the tables every player's
 * library syncs from: each puzzle and pack once, as an immutable edition
 * owned by no person. Re-running writes only what is missing or changed, and
 * a changed edition moves its document's public head to a new revision, so
 * attempts that cite the old revision keep their puzzle.
 */
export class SeedPlatformPacks {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: PlatformPackPorts
  ) {}

  async run(
    sets: readonly PlatformPackSet[]
  ): Promise<readonly PlatformPackSummary[]> {
    const summaries: PlatformPackSummary[] = [];
    const at = new Date(this.ports.clock.now()).toISOString();
    for (const set of sets) {
      if (set.packs.length > PLATFORM_PACK_LIMIT)
        throw new Error(
          `${set.gameId}: ${set.packs.length} packs exceed the ${PLATFORM_PACK_LIMIT} a library lists`
        );
      const plan = await this.#plan(set);
      if (plan.documents.length > 0)
        await this.db.transaction(async (tx) => this.#write(tx, plan, at));
      this.ports.logger.info('seed:puzzle-packs: game done', {
        gameId: set.gameId,
        packs: plan.packs,
        puzzles: plan.puzzles,
        replaced: plan.replaced,
      });
      summaries.push({
        gameId: set.gameId,
        packs: plan.packs,
        puzzles: plan.puzzles,
        replaced: plan.replaced,
      });
    }
    if (summaries.some((summary) => summary.packs + summary.puzzles > 0))
      await notifyChannels({
        sql: this.db,
        pubsub: this.ports.pubsub,
        topics: [puzzleContentTopic],
        tables: PLATFORM_TABLES,
        now: this.ports.clock.now,
        label: 'seed-platform-packs',
      });
    return summaries;
  }

  async #plan(set: PlatformPackSet): Promise<Plan> {
    const editions = platformEditions(
      set.gameId,
      { rulesVersion: set.rulesVersion },
      set.packs
    );
    const stored = new Map(
      (
        await this.db.query(sql<Stored>`
          SELECT id, published_revision_id, publication_count
          FROM puzzle_content_documents
          WHERE owner_id = 'bundled' AND game_id = ${set.gameId}
        `)
      ).map((row) => [row.id, row])
    );
    const order = new Map(
      set.packs.map((pack, index) => [
        `bundled:${set.gameId}:${pack.id}`,
        index,
      ])
    );
    const revisions = new Map(editions.revisions.map((rev) => [rev.id, rev]));
    const documents: (readonly [ContentDocument, number])[] = [];
    const written: ContentRevision[] = [];
    const items: (readonly RawValue[])[] = [];
    let replaced = 0;
    let packs = 0;
    let puzzles = 0;
    let ordinal = 0;
    for (const document of editions.documents) {
      const revision = revisions.get(document.published_revision_id ?? '');
      if (revision === undefined) continue;
      if (document.kind === 'pack') ordinal = order.get(document.id) ?? ordinal;
      const prior = stored.get(document.id);
      if (prior?.published_revision_id === revision.id) continue;
      const count = (prior?.publication_count ?? 0) + 1;
      if (prior !== undefined) replaced += 1;
      documents.push([{ ...document, publication_count: count }, ordinal]);
      written.push({ ...revision, edition: count });
      if (document.kind === 'pack') {
        packs += 1;
        for (const [position, item] of (
          decodePackDefinition(revision.definition)?.items ?? []
        ).entries())
          items.push([
            `${revision.id}:${position}`,
            document.owner_id,
            revision.id,
            item.puzzleId,
            item.revisionId,
            position,
          ]);
      } else puzzles += 1;
    }
    return { documents, revisions: written, items, packs, puzzles, replaced };
  }

  async #write(tx: SqlClient, plan: Plan, at: string): Promise<void> {
    // Revisions first: a head never points at a revision a reader cannot find.
    for (const rows of chunks(plan.revisions))
      await tx.run(sql`INSERT INTO puzzle_content_revisions
        (id, document_id, owner_id, game_id, kind, edition, title, description, difficulty, definition, rules_version, created_at, updated_at, deleted_at)
        VALUES ${bulk(
          rows.map((r) => [
            r.id,
            r.document_id,
            r.owner_id,
            r.game_id,
            r.kind,
            r.edition,
            r.title,
            r.description,
            r.difficulty,
            r.definition,
            r.rules_version,
            at,
            at,
            null,
          ])
        )}
        ON CONFLICT (id) DO NOTHING`);
    for (const rows of chunks(plan.documents))
      await tx.run(sql`INSERT INTO puzzle_content_documents
        (id, owner_id, game_id, kind, working_draft_id, published_revision_id, publication_count, status, created_at, updated_at, deleted_at)
        VALUES ${bulk(
          rows.map(([d]) => [
            d.id,
            d.owner_id,
            d.game_id,
            d.kind,
            null,
            d.published_revision_id,
            d.publication_count,
            'published',
            at,
            at,
            null,
          ])
        )}
        ON CONFLICT (id) DO UPDATE SET
          published_revision_id = excluded.published_revision_id,
          publication_count = excluded.publication_count,
          updated_at = excluded.updated_at`);
    for (const rows of chunks(plan.documents))
      await tx.run(sql`INSERT INTO puzzle_content_publications
        (id, owner_id, game_id, kind, published_revision_id, publication_count, status, published_at, created_at, updated_at, deleted_at)
        VALUES ${bulk(
          rows.map(([d, ordinal]) => [
            d.id,
            d.owner_id,
            d.game_id,
            d.kind,
            d.published_revision_id,
            d.publication_count,
            'published',
            new Date(PUBLISHED_EPOCH_MS + ordinal).toISOString(),
            at,
            at,
            null,
          ])
        )}
        ON CONFLICT (id) DO UPDATE SET
          published_revision_id = excluded.published_revision_id,
          publication_count = excluded.publication_count,
          published_at = excluded.published_at,
          updated_at = excluded.updated_at`);
    for (const rows of chunks(plan.items))
      await tx.run(sql`INSERT INTO puzzle_content_pack_items
        (id, owner_id, pack_revision_id, puzzle_id, puzzle_revision_id, position, created_at, updated_at, deleted_at)
        VALUES ${bulk(rows.map((row) => [...row, at, at, null]))}
        ON CONFLICT (id) DO NOTHING`);
  }
}
