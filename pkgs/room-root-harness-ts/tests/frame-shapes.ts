import { isPlainRecord } from '@pkgs/message-shared-ts/message';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';

// Frames captured from a fake transport arrive untyped. Each shape check
// names the fields a test reads, and shapedFrames fails loudly on any frame
// that does not carry them.
export function shapedFrames<T>(
  frames: readonly unknown[],
  isShape: (frame: unknown) => frame is T
): T[] {
  return frames.map((frame) => {
    if (!isShape(frame)) {
      throw new TypeError('frame does not have the expected shape');
    }
    return frame;
  });
}

export function isEntriesFrame(
  frame: unknown
): frame is { readonly entries: readonly LogEntry[] } {
  return isPlainRecord(frame) && Array.isArray(frame['entries']);
}

export function isErrorFrame(frame: unknown): frame is {
  readonly error: { readonly type: string; readonly reason?: string };
} {
  if (!isPlainRecord(frame)) return false;
  const error = frame['error'];
  return isPlainRecord(error) && typeof error['type'] === 'string';
}

export function isKindFrame(frame: unknown): frame is {
  readonly kind: string;
  readonly lastSeq?: number;
  readonly entries?: readonly LogEntry[];
} {
  return isPlainRecord(frame) && typeof frame['kind'] === 'string';
}
