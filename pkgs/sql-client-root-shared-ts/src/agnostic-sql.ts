export type AgnosticSqlBan = {
  readonly kind: string;
  readonly re: RegExp;
};

export const AGNOSTIC_SQL_BANS: readonly AgnosticSqlBan[] = [
  { kind: '::jsonb cast', re: /::\s*jsonb\b/i },
  { kind: '::timestamptz cast', re: /::\s*timestamptz\b/i },
  { kind: '::uuid cast', re: /::\s*uuid\b/i },
  { kind: '::json cast', re: /::\s*json\b/i },
  { kind: 'jsonb_* function', re: /\bjsonb_[a-z_]+\s*\(/i },
  { kind: 'jsonb -> operator', re: /->>?/ },
  { kind: 'FOR UPDATE', re: /\bFOR\s+UPDATE\b/i },
  { kind: 'SKIP LOCKED', re: /\bSKIP\s+LOCKED\b/i },
  { kind: 'pg_advisory_*', re: /\bpg_advisory_[a-z_]+\s*\(/i },
  { kind: 'hashtext(', re: /\bhashtext\s*\(/i },
  { kind: 'pg_catalog', re: /\bpg_catalog\b/i },
  { kind: 'ILIKE', re: /\bILIKE\b/i },
  { kind: 'DISTINCT ON', re: /\bDISTINCT\s+ON\s*\(/i },
  { kind: 'FILTER (WHERE', re: /\bFILTER\s*\(\s*WHERE\b/i },
  { kind: 'ANY (ARRAY', re: /\bANY\s*\(\s*ARRAY\s*\[/i },
  { kind: 'unnest(', re: /\bunnest\s*\(/i },
  { kind: 'INTERVAL literal', re: /\bINTERVAL\s+'/i },
  { kind: 'date_trunc(', re: /\bdate_trunc\s*\(/i },
  { kind: '$n positional param', re: /\$\d+\b/ },
  { kind: 'PRAGMA', re: /\bPRAGMA\b/i },
  { kind: 'strftime(', re: /\bstrftime\s*\(/i },
  { kind: "datetime('now')", re: /datetime\s*\(\s*['"]now['"]\s*\)/i },
  { kind: 'randomblob(', re: /\brandomblob\s*\(/i },
  { kind: 'AUTOINCREMENT', re: /\bAUTOINCREMENT\b/i },
  { kind: 'JSONB type', re: /\bJSONB\b/ },
  { kind: 'TIMESTAMPTZ type', re: /\bTIMESTAMPTZ\b/i },
];

export const NONDETERMINISTIC_SQL_BANS: readonly AgnosticSqlBan[] = [
  { kind: 'now()', re: /\bnow\s*\(\s*\)/i },
  {
    kind: 'CURRENT_TIMESTAMP / CURRENT_DATE / CURRENT_TIME',
    re: /\bcurrent_(?:timestamp|date|time)\b/i,
  },
  { kind: 'LOCALTIME / LOCALTIMESTAMP', re: /\blocal(?:time|timestamp)\b/i },
  {
    kind: 'clock_timestamp / statement_timestamp / transaction_timestamp / timeofday',
    re: /\b(?:clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)\s*\(/i,
  },
  {
    kind: 'database-generated id function',
    re: /\b(?:gen_random_uuid|gen_random_bytes|uuid_generate_v\w+|uuid_generate)\s*\(/i,
  },
  { kind: 'random()', re: /\brandom\s*\(\s*\)/i },
  {
    kind: 'sequence function',
    re: /\b(?:nextval|currval|lastval|setval)\s*\(/i,
  },
  {
    kind: 'serial or identity column',
    re: /\b(?:small|big)?serial\b|\bgenerated\s+(?:always|by\s+default)\s+as\s+identity\b/i,
  },
  {
    kind: "SQLite 'now' time modifier",
    re: /\b(?:date|time|datetime|julianday|unixepoch)\s*\([^)]*'now'/i,
  },
  { kind: 'last_insert_rowid()', re: /\blast_insert_rowid\s*\(/i },
  {
    kind: 'DEFAULT expression',
    re: /\bdefault\s*\(|\bdefault\s+(?:now|current_|gen_|uuid|random)/i,
  },
  {
    kind: 'trigger',
    re: /\bcreate\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\b/i,
  },
  {
    kind: 'pg_sleep / txid / backend pid',
    re: /\b(?:pg_sleep\w*|txid_current\w*|pg_backend_pid)\s*\(/i,
  },
];

export function findNondeterministicSql(sqlText: string): string | null {
  for (const ban of NONDETERMINISTIC_SQL_BANS) {
    if (ban.re.test(sqlText)) return ban.kind;
  }
  return null;
}

export class NonAgnosticSqlError extends Error {
  readonly kind: string;
  readonly sql: string;

  constructor(args: { readonly kind: string; readonly sql: string }) {
    const snippet =
      args.sql.length > 160 ? `${args.sql.slice(0, 160)}…` : args.sql;
    super(`Non-agnostic SQL (${args.kind}): ${snippet}`);
    this.name = 'NonAgnosticSqlError';
    this.kind = args.kind;
    this.sql = args.sql;
  }
}

export function assertAgnosticSql(sqlText: string): void {
  for (const ban of [...AGNOSTIC_SQL_BANS, ...NONDETERMINISTIC_SQL_BANS]) {
    if (ban.re.test(sqlText)) {
      throw new NonAgnosticSqlError({ kind: ban.kind, sql: sqlText });
    }
  }
}

export function findAgnosticSqlBan(sqlText: string): string | null {
  for (const ban of [...AGNOSTIC_SQL_BANS, ...NONDETERMINISTIC_SQL_BANS]) {
    if (ban.re.test(sqlText)) return ban.kind;
  }
  return null;
}
