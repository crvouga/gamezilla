import { expect, test } from 'bun:test';
import { catalogueSourceStream } from '@libs/game-puzzle-client-ts/catalogue-source-stream';

const HEADER = 'Id,Position,Line';
const SOURCE = {
  name: 'pile file',
  acceptsHeader: (columns: readonly string[]) => columns.join(',') === HEADER,
};

async function drain(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    parts.push(next.value);
  }
  return new Uint8Array(
    await new Blob(parts.map((part) => new Uint8Array(part))).arrayBuffer()
  );
}

function csvOf(rows: number) {
  const lines = Array.from(
    { length: rows },
    (_, i) => `r${String(i)},fen,m1 m2`
  );
  return new TextEncoder().encode(`${HEADER}\n${lines.join('\n')}\n`);
}

const never = new AbortController().signal;

test('a compressed file is decoded on the device and the plain bytes are what gets staged', async () => {
  const plain = csvOf(60_000);
  const packed = new Uint8Array(Bun.zstdCompressSync(plain));
  expect(packed.byteLength).toBeLessThan(plain.byteLength / 2);
  const file = new File([packed], 'pile_puzzles.csv.zst');
  expect(await drain(catalogueSourceStream(file, SOURCE, never))).toEqual(
    plain
  );
});

test('a plain file passes through byte for byte', async () => {
  const plain = csvOf(5_000);
  const file = new File([plain], 'pile_puzzles.csv');
  expect(await drain(catalogueSourceStream(file, SOURCE, never))).toEqual(
    plain
  );
});

test('a byte order mark and carriage returns on the header are accepted', async () => {
  const plain = new TextEncoder().encode(`﻿${HEADER}\r\na,b,c\r\n`);
  const file = new File([plain], 'a.csv');
  expect(await drain(catalogueSourceStream(file, SOURCE, never))).toEqual(
    plain
  );
});

test('a file with another header is refused before the rest of it is read', async () => {
  const body = new Uint8Array(12 * 1024 * 1024).fill(97);
  const wrong = new File([new TextEncoder().encode('id,fen\n'), body], 'x.csv');
  let slices = 0;
  const slice = wrong.slice.bind(wrong);
  Object.defineProperty(wrong, 'slice', {
    value: (...args: Parameters<File['slice']>) => {
      slices += 1;
      return slice(...args);
    },
  });
  await expect(
    drain(catalogueSourceStream(wrong, SOURCE, never))
  ).rejects.toThrow('Choose a pile file CSV with its original header.');
  expect(slices).toBeLessThanOrEqual(2);
});

test('a header-only file, an empty-looking file and a line without a newline are judged by their first line', async () => {
  const only = new File([new TextEncoder().encode(HEADER)], 'a.csv');
  expect(
    (await drain(catalogueSourceStream(only, SOURCE, never))).byteLength
  ).toBe(HEADER.length);
  const blank = new File([new TextEncoder().encode('\n\n')], 'a.csv');
  await expect(
    drain(catalogueSourceStream(blank, SOURCE, never))
  ).rejects.toThrow('The selected CSV is empty.');
});

test('a file that is not a compressed archive is refused with an error, not staged', async () => {
  const file = new File(
    [new TextEncoder().encode('this is not zstd at all')],
    'a.csv.zst'
  );
  await expect(
    drain(catalogueSourceStream(file, SOURCE, never))
  ).rejects.toThrow();
});

test('stopping aborts the read', async () => {
  const controller = new AbortController();
  const file = new File([csvOf(200_000)], 'a.csv');
  const stream = catalogueSourceStream(file, SOURCE, controller.signal);
  const reader = stream.getReader();
  await reader.read();
  controller.abort(new Error('stopped'));
  await expect(
    (async () => {
      for (;;) if ((await reader.read()).done) return;
    })()
  ).rejects.toThrow('stopped');
});
