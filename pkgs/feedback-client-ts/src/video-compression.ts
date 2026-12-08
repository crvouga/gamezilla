import { attachmentName } from '@pkgs/feedback-shared-ts/bug-report';

export const VIDEO_COMPRESSION_LIMITS = {
  maxLongEdge: 1280,
  maxShortEdge: 720,
  defaultFps: 24,
  lowBitrateFps: 15,
  lowBitrateThresholdBps: 600_000,
  minBitrateBps: 200_000,
  maxBitrateBps: 2_500_000,
  budgetRatio: 0.85,
  maxDurationSeconds: 180,
} as const;

export type VideoCompressionPlan = {
  readonly width: number;
  readonly height: number;
  readonly videoBitsPerSecond: number;
  readonly fps: number;
};

export type VideoMimeFormat = {
  readonly mimeType: string;
  readonly extension: string;
};

type PlanInput = {
  readonly width: number;
  readonly height: number;
  readonly durationSeconds: number;
  readonly maxBytes: number;
};

const PREFERRED_VIDEO_FORMATS: readonly VideoMimeFormat[] = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: '.mp4' },
  { mimeType: 'video/mp4', extension: '.mp4' },
  { mimeType: 'video/webm;codecs=vp9', extension: '.webm' },
  { mimeType: 'video/webm;codecs=vp8', extension: '.webm' },
  { mimeType: 'video/webm', extension: '.webm' },
];

const VIDEO_EXTENSION = /\.(mp4|mov|webm|m4v|mkv|avi|ogv|3gp)$/i;

function evenDimension(value: number): number {
  return Math.max(2, Math.floor(value / 2) * 2);
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isValidPlanInput(input: PlanInput): boolean {
  const positive = [
    input.width,
    input.height,
    input.durationSeconds,
    input.maxBytes,
  ].every(isPositiveFinite);
  return (
    positive &&
    input.durationSeconds <= VIDEO_COMPRESSION_LIMITS.maxDurationSeconds
  );
}

function targetDimensions(
  width: number,
  height: number
): { readonly width: number; readonly height: number } {
  const landscape = width >= height;
  const maxWidth = landscape
    ? VIDEO_COMPRESSION_LIMITS.maxLongEdge
    : VIDEO_COMPRESSION_LIMITS.maxShortEdge;
  const maxHeight = landscape
    ? VIDEO_COMPRESSION_LIMITS.maxShortEdge
    : VIDEO_COMPRESSION_LIMITS.maxLongEdge;
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: evenDimension(width * scale),
    height: evenDimension(height * scale),
  };
}

export function planVideoCompression(
  input: PlanInput
): VideoCompressionPlan | null {
  if (!isValidPlanInput(input)) return null;
  const targetBitsPerSecond = Math.floor(
    (input.maxBytes * VIDEO_COMPRESSION_LIMITS.budgetRatio * 8) /
      input.durationSeconds
  );
  if (targetBitsPerSecond < VIDEO_COMPRESSION_LIMITS.minBitrateBps) return null;
  const videoBitsPerSecond = Math.min(
    VIDEO_COMPRESSION_LIMITS.maxBitrateBps,
    targetBitsPerSecond
  );
  const fps =
    videoBitsPerSecond < VIDEO_COMPRESSION_LIMITS.lowBitrateThresholdBps
      ? VIDEO_COMPRESSION_LIMITS.lowBitrateFps
      : VIDEO_COMPRESSION_LIMITS.defaultFps;
  return {
    ...targetDimensions(input.width, input.height),
    videoBitsPerSecond,
    fps,
  };
}

export function pickVideoMimeType(
  isTypeSupported: (mimeType: string) => boolean
): VideoMimeFormat | null {
  for (const format of PREFERRED_VIDEO_FORMATS) {
    if (isTypeSupported(format.mimeType)) return format;
  }
  return null;
}

export function compressedVideoName(
  originalName: string,
  extension: string
): string {
  const clean = attachmentName(originalName);
  const stem = VIDEO_EXTENSION.test(clean)
    ? clean.replace(VIDEO_EXTENSION, '')
    : clean;
  return attachmentName(`${stem || 'video'}${extension}`);
}
