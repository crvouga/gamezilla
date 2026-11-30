import { expect, test } from 'bun:test';
import {
  catalogueCsvParts,
  catalogueCsvRecords,
} from '@libs/game-puzzle-client-ts/catalogue-csv-parts';
import { catalogueFileStream } from '@libs/game-puzzle-client-ts/catalogue-file-stream';
import { uploadCatalogueSource } from '@libs/game-puzzle-client-ts/upload-catalogue-source';

const HEADER =
  'Id,Position,Line,Rating,Deviation,Popularity,Plays,Themes,Url,Tags';
/** A game's file: its header, and newer exports with one more column. */
const SOURCE = {
  name: 'pile file',
  acceptsHeader: (columns: readonly string[]) =>
    columns.slice(0, 10).join(',') === HEADER &&
    (columns.length === 10 ||
      (columns.length === 11 && columns[10] === 'Extra')),
};
function stream(text: string, chunkSize = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.slice(offset, offset + chunkSize));
      offset += chunkSize;
    },
  });
}
async function collect<T>(source: AsyncIterable<T>): Promise<T[]> {
  const values: T[] = [];
  for await (const value of source) values.push(value);
  return values;
}

test('record framing survives quoted newlines, escaped quotes, CRLF, and split UTF-8', async () => {
  expect(
    await collect(
      catalogueCsvRecords(stream('a,"b\nç"\r\n"c""d",e\nlast,row', 1))
    )
  ).toEqual(['a,"b\nç"', '"c""d",e', 'last,row']);
});

test("every part keeps the file's own header and each upload is bounded", async () => {
  const parts = await collect(
    catalogueCsvParts(
      stream(
        `\uFEFF${HEADER},Extra\r\n${Array.from({ length: 501 }, (_, id) => `${id},fen,moves,1200,80,50,10,mate,,,`).join('\r\n')}`
      ),
      SOURCE
    )
  );
  expect(parts.map((part) => part.rows)).toEqual([250, 250, 1]);
  expect(parts.every((part) => part.csv.startsWith(`${HEADER},Extra\n`))).toBe(
    true
  );
  expect(
    (
      await collect(
        catalogueCsvParts(stream(`${HEADER}\na,b,c,d,e,f,g,h,i,j`), SOURCE)
      )
    )[0]?.rows
  ).toBe(1);
});

test('refuses wrong headers, truncated CSV and excessive records', async () => {
  await expect(
    collect(catalogueCsvParts(stream('id,fen\na,b'), SOURCE))
  ).rejects.toThrow('original header');
  await expect(
    collect(catalogueCsvParts(stream(`${HEADER}\n"unfinished`), SOURCE))
  ).rejects.toThrow('quoted field');
  await expect(
    collect(
      catalogueCsvParts(stream(`${HEADER}\n${'x'.repeat(16_001)}`), SOURCE)
    )
  ).rejects.toThrow('oversized record');
  await expect(collect(catalogueCsvParts(stream(''), SOURCE))).rejects.toThrow(
    'empty'
  );
});

test.each(['csv', 'csv.zst'])(
  'uploads a .%s file through the CSV pipeline',
  async (extension) => {
    const csv = `${HEADER}\na,b,c,d,e,f,g,h,i,j\n`;
    const bytes = new TextEncoder().encode(csv);
    const file = new File(
      [
        extension === 'csv.zst'
          ? new Uint8Array(Bun.zstdCompressSync(bytes))
          : bytes,
      ],
      `pile_puzzles.${extension}`
    );
    expect(
      await collect(
        catalogueCsvParts(catalogueFileStream(file, SOURCE.name), SOURCE)
      )
    ).toEqual([{ csv, rows: 1 }]);
    const uploads: { id: string; part: number; csv: string }[] = [];
    const progress: number[] = [];
    const chunks = await uploadCatalogueSource(
      file,
      SOURCE,
      {
        uploadId: 'pile-source',
        signal: new AbortController().signal,
        onProgress: () => undefined,
        onFileProgress: (fraction) => progress.push(fraction),
      },
      async (id, part, value) => {
        expect(progress).toEqual([]);
        uploads.push({ id, part, csv: value });
      }
    );
    expect(chunks).toBe(1);
    expect(uploads).toEqual([{ id: 'pile-source', part: 0, csv }]);
    expect(progress).toEqual([0.99]);
  }
);

test('stopping an upload closes the source without sending later parts', async () => {
  const controller = new AbortController();
  const file = new File(
    [
      `${HEADER}\n${Array.from({ length: 501 }, (_, id) => `${id},fen,moves,1200,80,50,10,mate,,`).join('\n')}`,
    ],
    'pile.csv'
  );
  const sent: number[] = [];
  const progress: number[] = [];
  await expect(
    uploadCatalogueSource(
      file,
      SOURCE,
      {
        uploadId: 'cancelled',
        signal: controller.signal,
        onProgress: (rows) => {
          progress.push(rows);
        },
      },
      async (_id, part) => {
        sent.push(part);
        controller.abort();
      }
    )
  ).rejects.toThrow();
  expect(sent).toEqual([0]);
  expect(progress).toEqual([250]);
});
