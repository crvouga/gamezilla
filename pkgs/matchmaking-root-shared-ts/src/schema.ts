export type MatchmakingSchema = {
  readonly partitionKeys?: readonly string[];
  readonly primaryNumericKey?: string;
  readonly bucketWidth?: number;
};
