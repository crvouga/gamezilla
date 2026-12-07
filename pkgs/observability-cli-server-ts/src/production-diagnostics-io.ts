import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  diagnosticsEnd,
  planetScaleTarget,
  safeLibraryList,
  safeName,
  saveHangQueries,
  summarizeExtensions,
  summarizeIndexMetadata,
  summarizeParameters,
  summarizeTraceHits,
} from './production-diagnostics';

type DiagnosticsOptions = {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly signal: AbortSignal;
  readonly now: number;
};

function required(options: DiagnosticsOptions, name: string): string {
  const value = options.env[name]?.trim();
  if (!value) throw new Error('Missing diagnostics configuration');
  return value;
}

async function readJson(
  options: DiagnosticsOptions,
  url: string,
  authorization: string
): Promise<unknown> {
  const response = await options.fetch(url, {
    headers: { authorization, accept: 'application/json' },
    redirect: 'error',
    signal: options.signal,
  });
  if (!response.ok) throw new HttpStatusError(response.status);
  return response.json();
}

async function planetScaleDiagnostics(
  options: DiagnosticsOptions,
  endpoint: 'parameters' | 'extensions'
) {
  const target = planetScaleTarget(
    required(options, 'DIAGNOSTICS_PRODUCT_IDENTITY')
  );
  const authorization = `${required(options, 'PLANETSCALE_SERVICE_TOKEN_ID')}:${required(options, 'PLANETSCALE_SERVICE_TOKEN')}`;
  const response = await readJson(
    options,
    `${target}/${endpoint}`,
    authorization
  );
  if (!Array.isArray(response))
    throw new Error('Unexpected PlanetScale response');
  const rows =
    endpoint === 'parameters'
      ? summarizeParameters(response)
      : summarizeExtensions(response);
  return { catalogRows: response.length, reportedRows: rows.length, rows };
}

class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super('Diagnostics HTTP failure');
  }
}

type CatalogDb = Awaited<ReturnType<typeof openPgClient>>['sqlClient'];

async function readSettings(db: CatalogDb) {
  const settings = await db.query(sql<{
    preloaded: string | null;
    pending_restart: boolean;
    in_recovery: boolean;
    compute_query_id: string;
    can_read_all_stats: boolean;
    extension_schema: string | null;
    extension_version: string | null;
  }>`
      SELECT s.setting AS preloaded, s.pending_restart, pg_is_in_recovery() AS in_recovery,
        current_setting('compute_query_id') AS compute_query_id,
        pg_has_role('pg_read_all_stats', 'USAGE') AS can_read_all_stats,
        n.nspname AS extension_schema, e.extversion AS extension_version
      FROM pg_settings s
      LEFT JOIN pg_extension e ON e.extname = 'pg_stat_statements'
      LEFT JOIN pg_namespace n ON n.oid = e.extnamespace
      WHERE s.name = 'shared_preload_libraries'
    `);
  return settings.map((row) => ({
    preload: safeLibraryList(row.preloaded),
    pendingRestart: row.pending_restart,
    inRecovery: row.in_recovery,
    computeQueryId: safeName(row.compute_query_id),
    canReadAllStats: row.can_read_all_stats,
    extensionSchema: safeName(row.extension_schema),
    extensionVersion: /^\d+(\.\d+)*$/.test(row.extension_version ?? '')
      ? row.extension_version
      : null,
  }));
}

async function readIndexes(db: CatalogDb) {
  const indexes = await db.query(sql<{
    table_name: string;
    index_name: string;
    valid: boolean;
    ready: boolean;
    owned_comment: string | null;
    scans: string | null;
    access_method: string;
    is_unique: boolean;
    definition_hash: string;
  }>`
      SELECT t.relname AS table_name, i.relname AS index_name,
        ix.indisvalid AS valid, ix.indisready AS ready,
        left(obj_description(i.oid, 'pg_class'), 4096) AS owned_comment,
        stats.idx_scan::text AS scans, am.amname AS access_method,
        ix.indisunique AS is_unique,
        md5(jsonb_build_array(ix.indkey::text, ix.indnkeyatts, ix.indclass::text,
          ix.indoption::text, ix.indcollation::text, ix.indexprs::text,
          pg_get_expr(ix.indpred, ix.indrelid), am.amname)::text) AS definition_hash
      FROM pg_index ix
      JOIN pg_class i ON i.oid = ix.indexrelid
      JOIN pg_class t ON t.oid = ix.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_am am ON am.oid = i.relam
      LEFT JOIN pg_stat_user_indexes stats ON stats.indexrelid = i.oid
      WHERE n.nspname = 'public'
        AND (NOT ix.indisvalid OR EXISTS (
          SELECT FROM pg_index owned
          JOIN pg_class owned_class ON owned_class.oid = owned.indexrelid
          WHERE owned.indrelid = t.oid AND starts_with(owned_class.relname, 'autoidx_')
        ))
      ORDER BY ix.indisvalid, t.relname, i.relname
      LIMIT 101
    `);
  return {
    indexLimitReached: indexes.length > 100,
    indexes: indexes.slice(0, 100).map((row) => ({
      table: safeName(row.table_name),
      index: safeName(row.index_name),
      valid: row.valid,
      ready: row.ready,
      metadata: summarizeIndexMetadata(row.index_name, row.owned_comment),
      scans: row.scans,
      accessMethod: safeName(row.access_method),
      unique: row.is_unique,
      definitionHash: row.definition_hash,
    })),
  };
}

async function databaseDiagnostics(options: DiagnosticsOptions) {
  const opened = await openPgClient({
    connectionString: required(options, 'OBS_READONLY_DATABASE_URL'),
    dbScope: createPostgresDbScope('public'),
    clientOptions: {
      application_name: 'production-diagnostics',
      connectionTimeoutMillis: 8_000,
      query_timeout: 8_000,
    },
  });
  try {
    const settings = await readSettings(opened.sqlClient);
    const indexes = await readIndexes(opened.sqlClient);
    return { settings, ...indexes };
  } finally {
    await opened.sqlClient.disconnect();
  }
}

async function tempoDiagnostics(options: DiagnosticsOptions, end: number) {
  const url = new URL(required(options, 'OBS_TEMPO_URL'));
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('Invalid Tempo URL');
  }
  const token = required(options, 'OBS_TEMPO_TOKEN');
  const user = options.env['OBS_TEMPO_USER']?.trim();
  const authorization = user
    ? `Basic ${btoa(`${user}:${token}`)}`
    : `Bearer ${token}`;
  return Promise.all(
    saveHangQueries(end).map(async ({ seconds, condition, params }) => {
      const result = await readJson(
        options,
        `${url.href.replace(/\/$/, '')}/api/search?${params}`,
        authorization
      );
      return { seconds, condition, ...summarizeTraceHits(result) };
    })
  );
}

async function report(title: string, collect: () => Promise<unknown>) {
  const heading = `## ${title}

`;
  try {
    const result = await collect();
    return {
      ok: true,
      text: [
        heading.trimEnd(),
        '',
        '```json',
        JSON.stringify(result, null, 2),
        '```',
      ].join('\n'),
    };
  } catch (error) {
    const reason =
      error instanceof HttpStatusError
        ? `HTTP ${error.status}`
        : 'collection failed';
    return { ok: false, text: `${heading}${reason}` };
  }
}

export async function collectProductionDiagnostics(
  options: DiagnosticsOptions
) {
  const sections = await Promise.all([
    report('PlanetScale parameters', () =>
      planetScaleDiagnostics(options, 'parameters')
    ),
    report('PlanetScale extensions', () =>
      planetScaleDiagnostics(options, 'extensions')
    ),
    report('Postgres catalog', () => databaseDiagnostics(options)),
    report('Save-hang Tempo samples', async () => {
      const end = diagnosticsEnd(
        options.env['DIAGNOSTICS_WINDOW_END'] ?? '',
        options.now
      );
      return {
        endUtc: new Date(end * 1000).toISOString(),
        windows: await tempoDiagnostics(options, end),
      };
    }),
  ]);
  return {
    text: sections.map((section) => section.text).join('\n\n'),
    ok: sections.every((section) => section.ok),
  };
}
