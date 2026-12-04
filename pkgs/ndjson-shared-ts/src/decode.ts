import type {
  NdjsonEndFrame,
  NdjsonErrorFrame,
  NdjsonFrame,
  NdjsonResultFrame,
} from './frames';

function isResultFrame(o: Record<string, unknown>): o is NdjsonResultFrame {
  return (
    o['frame'] === 'result' && typeof o['index'] === 'number' && 'result' in o
  );
}

function isErrorFrame(o: Record<string, unknown>): o is NdjsonErrorFrame {
  return (
    o['frame'] === 'error' &&
    typeof o['index'] === 'number' &&
    typeof o['status'] === 'number' &&
    typeof o['message'] === 'string'
  );
}

function isEndFrame(o: Record<string, unknown>): o is NdjsonEndFrame {
  return o['frame'] === 'end';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isNdjsonFrame(raw: unknown): raw is NdjsonFrame {
  if (!isRecord(raw)) return false;
  return isResultFrame(raw) || isErrorFrame(raw) || isEndFrame(raw);
}

function payloadFromStreamLine(line: string): string | null {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith(':')) return null;
  if (trimmed.startsWith('data:')) {
    return trimmed.slice('data:'.length).trimStart();
  }
  return trimmed;
}

function parseStreamLine(line: string): NdjsonFrame | null {
  const payload = payloadFromStreamLine(line);
  if (payload === null) return null;
  const parsed: unknown = JSON.parse(payload);
  if (!isNdjsonFrame(parsed)) {
    throw new Error(
      `ndjson: unrecognized frame shape: ${payload.slice(0, 120)}`
    );
  }
  return parsed;
}

export class NdjsonStreamDecoder {
  private buffer = '';
  private readonly decoder = new TextDecoder('utf-8');

  push(chunk: Uint8Array, final = false): NdjsonFrame[] {
    this.buffer += this.decoder.decode(chunk, { stream: !final });
    const frames: NdjsonFrame[] = [];
    const lines = this.buffer.split('\n');
    const tail = lines.pop() ?? '';
    this.consumeLines(lines, tail, frames);
    if (final && this.buffer.length > 0) {
      const f = parseStreamLine(this.buffer);
      this.buffer = '';
      if (f !== null) frames.push(f);
    }
    return frames;
  }

  private consumeLines(
    lines: readonly string[],
    tail: string,
    frames: NdjsonFrame[]
  ): void {
    let consumed = 0;
    try {
      for (const line of lines) {
        consumed++;
        const f = parseStreamLine(line);
        if (f !== null) frames.push(f);
      }
    } finally {
      this.buffer = [...lines.slice(consumed), tail].join('\n');
    }
  }
}
