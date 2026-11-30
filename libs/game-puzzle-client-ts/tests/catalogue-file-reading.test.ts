import { expect, test } from 'bun:test';
import { readCatalogueFile } from '@libs/game-puzzle-client-ts/catalogue-file-reading';
import { uploadCatalogueSource } from '@libs/game-puzzle-client-ts/upload-catalogue-source';

const HEADER = 'Id,Position,Line';
const CSV = `${HEADER}\na,b,c\n`;
const SOURCE = {
  name: 'pile file',
  acceptsHeader: (columns: readonly string[]) => columns.join(',') === HEADER,
};

// regression: lichess-file-native-stream
test.each(['csv', 'csv.zst'])(
  'reads a disk-backed .%s selection when its native stream fails before upload',
  async (extension) => {
    const bytes = new TextEncoder().encode(CSV);
    const file = new File(
      [
        extension === 'csv.zst'
          ? new Uint8Array(Bun.zstdCompressSync(bytes))
          : bytes,
      ],
      `pile_puzzles.${extension}`
    );
    Object.defineProperty(file, 'stream', {
      value: () => {
        throw new TypeError('network error');
      },
    });
    const parts: string[] = [];
    expect(
      await uploadCatalogueSource(
        file,
        SOURCE,
        {
          uploadId: 'disk-backed-file',
          signal: new AbortController().signal,
          onProgress: () => undefined,
        },
        async (_id, _part, csv) => {
          parts.push(csv);
        }
      )
    ).toBe(1);
    expect(parts).toEqual([CSV]);
  }
);

test('reads a large selection in bounded ranges and stops reading on cancellation', async () => {
  const file = new File([new Uint8Array(5 * 1024 * 1024)], 'pile.csv');
  const slice = file.slice.bind(file);
  const ranges: number[] = [];
  Object.defineProperty(file, 'slice', {
    value: (start: number, end: number) => {
      ranges.push(end - start);
      return slice(start, end);
    },
  });
  const reader = readCatalogueFile(file, SOURCE.name).getReader();
  const first = await reader.read();
  expect(first.done).toBe(false);
  expect(first.value?.byteLength).toBeLessThan(file.size);
  expect(ranges).toHaveLength(1);
  await reader.cancel();
  expect((await reader.read()).done).toBe(true);
  expect(ranges).toHaveLength(1);
});

test('explains a device file read failure without attributing it to the upload network', async () => {
  const file = new File([CSV], 'pile_puzzles.csv.zst');
  Object.defineProperty(file, 'slice', {
    value: () => {
      throw new TypeError('network error');
    },
  });
  await expect(
    readCatalogueFile(file, SOURCE.name).getReader().read()
  ).rejects.toThrow('Could not read the selected pile file from this device');
});
