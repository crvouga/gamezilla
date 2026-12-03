export const MATCHMAKING_PAYLOAD_LIMITS = {
  maxDataKeys: 64,
  maxFormulas: 8,
  maxTermsPerFormula: 32,
  maxStringBytes: 1024,
  maxMetadataBytes: 1024,
} as const;

export const MATCHMAKING_MIN_GROUP_SIZE = 2;
export const MATCHMAKING_MAX_GROUP_SIZE = 16;
