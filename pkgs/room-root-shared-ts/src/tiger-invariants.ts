export const TIGER_INVARIANTS = [
  'log-seq-contiguity',
  'live-vs-log',
  'command-id-dedup-stable',
  'durable-queue-matches-memory',
  'healed-queue-drained',
  'client-lastseq-equals-server-tip',
] as const;

export type TigerInvariant = (typeof TIGER_INVARIANTS)[number];

export const TIGER_MID_CHAOS_INVARIANTS = [
  'log-seq-contiguity',
  'live-vs-log',
  'command-id-dedup-stable',
  'durable-queue-matches-memory',
] as const satisfies readonly TigerInvariant[];

export const TIGER_POST_CONVERGE_INVARIANTS = [
  'healed-queue-drained',
  'client-lastseq-equals-server-tip',
] as const satisfies readonly TigerInvariant[];
