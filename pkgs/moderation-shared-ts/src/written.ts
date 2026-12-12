declare const writtenAs: unique symbol;

export type Written<K extends string> = {
  readonly [writtenAs]: K;
};
