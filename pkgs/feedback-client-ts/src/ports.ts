import type { ScreenBox, ScreenshotFile } from '@pkgs/feedback-shared-ts/types';

export type ScreenshotOptions = {
  readonly highlight?: ScreenBox | undefined;
};

export type ScreenshotPort = {
  capture(options?: ScreenshotOptions): Promise<ScreenshotFile | null>;
};

export type ConnectionPort = {
  online(): boolean;
  subscribe(listener: () => void): () => void;
};

export type MotionSample = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

export type MotionPort = {
  readonly available: boolean;
  readonly needsPermission: boolean;
  requestPermission(): Promise<boolean>;
  subscribe(listener: (sample: MotionSample) => void): () => void;
};

export type EditCommand = 'cut' | 'copy' | 'undo' | 'redo' | 'selectAll';

export type BrowserPort = {
  writeText(text: string): Promise<boolean>;
  readText(): Promise<string | null>;
  edit(command: EditCommand): boolean;
  insertText(text: string): boolean;
  copyImage(url: string): Promise<boolean>;
  saveImage(url: string): void;
  openInNewTab(url: string): void;
  search(words: string): void;
  follow(link: Element): void;
  history(): { readonly back: boolean; readonly forward: boolean };
  back(): void;
  forward(): void;
  reload(): void;
  print(): void;
  pageUrl(): string;
};
