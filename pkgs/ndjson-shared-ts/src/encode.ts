import type { NdjsonFrame } from './frames';

export function encodeNdjsonFrame<T>(frame: NdjsonFrame<T>): string {
  return `data: ${JSON.stringify(frame)}\n\n`;
}
