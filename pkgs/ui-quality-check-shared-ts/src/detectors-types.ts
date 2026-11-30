export interface RgbImage {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export type ImageInput = string | Uint8Array | RgbImage;

export interface DetectorInfo {
  readonly id: string;
  readonly version: string;
  readonly executionProvider: string;
}

export interface QualityScore {
  readonly quality: number;
  readonly evidence?: string;
}

export interface QualityDetector {
  readonly info: DetectorInfo;
  initialize(): Promise<void>;
  score(
    images: readonly RgbImage[],
    signal?: AbortSignal
  ): Promise<readonly QualityScore[]>;
  dispose(): Promise<void>;
  metrics?(): { inferenceMs: number; windowsProcessed: number };
}

export interface SequenceDetector {
  readonly info: DetectorInfo;
  initialize(): Promise<void>;
  observe(image: RgbImage, timestampMs: number): Promise<void>;
  finish(): Promise<
    readonly { timestampMs: number; quality: number; evidence: string }[]
  >;
  dispose(): Promise<void>;
}
