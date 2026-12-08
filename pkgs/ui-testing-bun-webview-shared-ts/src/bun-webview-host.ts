import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';

export type BunWebView = {
  navigate(url: string): Promise<void>;
  click(selector: string): Promise<void>;
  click(
    x: number,
    y: number,
    options?: { readonly button?: 'left' | 'right' | 'middle' }
  ): Promise<void>;
  press(key: string): Promise<void>;
  evaluate(script: string): Promise<unknown>;
  screenshot(): Promise<Blob | Uint8Array | Buffer>;
  close(): void;
};

export type BunWebviewHost = {
  readonly clock?: Clock;
  readonly timers: Timers;
  readonly drawnBoxes?: boolean;
  readonly nextPressId: () => number;
  readonly readVisibility?: (expression: string) => Promise<boolean>;
  resolveView(selector: string): Promise<BunWebView>;
};
