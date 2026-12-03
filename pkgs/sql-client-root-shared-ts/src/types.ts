export const SQL_DATA_DUMP_VERSION = 1 as const;

export type SqlDumpValue =
  | null
  | boolean
  | number
  | string
  | readonly SqlDumpValue[]
  | { readonly [key: string]: SqlDumpValue };

export type SqlTableDump = {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly SqlDumpValue[])[];
};

export type SqlDataDump = {
  readonly version: typeof SQL_DATA_DUMP_VERSION;
  readonly tables: Readonly<Record<string, SqlTableDump>>;
};

export type SqlDataDumpOptions = {
  readonly tables?: readonly string[];
};
