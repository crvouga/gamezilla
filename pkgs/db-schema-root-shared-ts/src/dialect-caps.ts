export type DialectCaps = {
  readonly concurrentIndexes: boolean;
  readonly tableRebuild: boolean;
  readonly refuseDestructiveDdl: boolean;
  readonly dropRetired: boolean;
};

export const POSTGRES_CAPS: DialectCaps = {
  concurrentIndexes: true,
  tableRebuild: false,
  refuseDestructiveDdl: true,
  dropRetired: false,
};

export const SQLITE_CAPS: DialectCaps = {
  concurrentIndexes: false,
  tableRebuild: true,
  refuseDestructiveDdl: false,
  dropRetired: true,
};
