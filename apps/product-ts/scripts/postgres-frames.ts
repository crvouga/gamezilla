export type Frame = { readonly tag: number | null; readonly bytes: Buffer };

export const SSL_REQUEST = 80_877_103;
export const GSS_REQUEST = 80_877_104;
export const CANCEL_REQUEST = 80_877_102;
export const TAG = {
  query: 0x51,
  parse: 0x50,
  sync: 0x53,
  terminate: 0x58,
  readyForQuery: 0x5a,
} as const;
export const IDLE = 0x49;
export const SSL_ACCEPTED = 0x53;

export type FrameReader = {
  expectRaw(count: number): void;
  push(chunk: Buffer): Frame[];
};

function headerLengthOf(untagged: boolean): number {
  return untagged ? 4 : 5;
}

function frameTotalLength(buffer: Buffer, untagged: boolean): number {
  const length = buffer.readInt32BE(untagged ? 0 : 1);
  return untagged ? length : length + 1;
}

function isNegotiationRequest(bytes: Buffer): boolean {
  const code = bytes.length >= 8 ? bytes.readInt32BE(4) : 0;
  return code === SSL_REQUEST || code === GSS_REQUEST;
}

export function createFrameReader(clientSide: boolean): FrameReader {
  let buffer: Buffer = Buffer.alloc(0);
  let untagged = clientSide;
  let rawBytes = 0;

  const takeRaw = (): Frame => {
    const take = Math.min(rawBytes, buffer.length);
    const bytes = buffer.subarray(0, take);
    buffer = buffer.subarray(take);
    rawBytes -= take;
    return { tag: null, bytes };
  };

  const takeFrame = (): Frame | null => {
    if (buffer.length < headerLengthOf(untagged)) return null;
    const total = frameTotalLength(buffer, untagged);
    if (buffer.length < total) return null;
    const bytes = buffer.subarray(0, total);
    buffer = buffer.subarray(total);
    if (!untagged) return { tag: bytes[0] ?? null, bytes };
    if (!isNegotiationRequest(bytes)) untagged = false;
    return { tag: null, bytes };
  };

  const takeNext = (): Frame | null => {
    if (rawBytes > 0) return buffer.length === 0 ? null : takeRaw();
    return takeFrame();
  };

  return {
    expectRaw(count) {
      rawBytes = count;
    },
    push(chunk) {
      buffer = Buffer.concat([buffer, chunk]);
      const frames: Frame[] = [];
      const pendingBytes = buffer.length;
      for (let step = 0; step <= pendingBytes; step++) {
        const frame = takeNext();
        if (frame === null) break;
        frames.push(frame);
      }
      return frames;
    },
  };
}

function cString(buffer: Buffer, from: number): { text: string; end: number } {
  const end = buffer.indexOf(0, from);
  const stop = end < 0 ? buffer.length : end;
  return { text: buffer.toString('utf8', from, stop), end: stop + 1 };
}

export function statementOf(frame: Frame): string | null {
  if (frame.tag === TAG.query) return cString(frame.bytes, 5).text;
  if (frame.tag === TAG.parse) {
    const name = cString(frame.bytes, 5);
    return cString(frame.bytes, name.end).text;
  }
  return null;
}

export function fatalPoolError(message: string): Buffer {
  const field = (code: string, text: string) =>
    Buffer.concat([Buffer.from(code + text), Buffer.from([0])]);
  const body = Buffer.concat([
    field('S', 'FATAL'),
    field('V', 'FATAL'),
    field('C', '58000'),
    field('M', message),
    Buffer.from([0]),
  ]);
  const head = Buffer.alloc(5);
  head[0] = 0x45;
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
}
