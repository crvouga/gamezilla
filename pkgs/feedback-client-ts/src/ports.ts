import type { ScreenBox, ScreenshotFile } from '@pkgs/feedback-shared-ts/types';

export type ScreenshotOptions = {
  readonly highlight?: ScreenBox | undefined;
  readonly signal?: AbortSignal | undefined;
};

export type ScreenshotPort = {
  capture(options?: ScreenshotOptions): Promise<ScreenshotFile | null>;
};

export type VideoCompressionInput = {
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
  blob(): Promise<Blob>;
};

export type VideoCompressionOptions = {
  readonly maxBytes: number;
  readonly signal?: AbortSignal | undefined;
};

export type CompressedVideo = {
  readonly name: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
};

export type VideoCompressionPort = {
  compress(
    file: VideoCompressionInput,
    options: VideoCompressionOptions
  ): Promise<CompressedVideo | null>;
};

export type ConnectionPort = {
  online(): boolean;
  subscribe(listener: () => void): () => void;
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
