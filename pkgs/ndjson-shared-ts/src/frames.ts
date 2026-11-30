export type NdjsonResultFrame<T = unknown> = {
  readonly frame: 'result';
  readonly index: number;
  readonly result: T;
};

export type NdjsonErrorFrame = {
  readonly frame: 'error';
  readonly index: number;
  readonly status: number;
  readonly message: string;
  readonly kind?: string;
  readonly context?: Record<string, unknown>;
};

export type NdjsonEndFrame = {
  readonly frame: 'end';
};

export type NdjsonFrame<T = unknown> =
  | NdjsonResultFrame<T>
  | NdjsonErrorFrame
  | NdjsonEndFrame;
