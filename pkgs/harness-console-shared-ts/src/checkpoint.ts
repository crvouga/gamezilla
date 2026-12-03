export type HarnessCheckpointSqlFormat =
  | 'sqlm'
  | 'sqlite3-image'
  | 'logical'
  | 'mixed-pgmm-sqlm';

export type HarnessCheckpointRoomDump = {
  readonly liveCheckpoint: unknown;
  readonly entries: readonly unknown[];
  readonly dedup: Readonly<Record<string, unknown>>;
};

export type HarnessCheckpoint = {
  readonly label: string;
  readonly capturedAtMs: number;
  readonly clockMs: number;
  readonly clockPaused: boolean;
  readonly localSchemaVersion: number;
  readonly clientIds: readonly string[];
  readonly serverIds: readonly string[];
  readonly roomTopics: readonly string[];
  readonly partitions: readonly string[];
  readonly skewByAddress: Readonly<Record<string, number>>;
  readonly downAddresses: readonly string[];
  readonly evictedAddresses: readonly string[];
  readonly sqlFormat: HarnessCheckpointSqlFormat;
  readonly serverSql: Uint8Array;
  readonly clientSql: Readonly<Record<string, Uint8Array>>;
  readonly clientKv: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly rooms: Readonly<Record<string, HarnessCheckpointRoomDump>>;
};
