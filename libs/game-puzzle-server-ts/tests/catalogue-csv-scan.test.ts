import { expect, test } from 'bun:test';
import {
  CatalogueSourceError,
  MAX_RECORD_BYTES,
  readCsvHeader,
  scanCsvRecords,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-csv-scan';

const bytes = (text: string) => new TextEncoder().encode(text);

test('a scan stops at the first record boundary at or after the limit', () => {
  const scan = scanCsvRecords(bytes('aaaa\nbbbb\ncccc\n'), {
    limit: 6,
    final: false,
  });
  expect(scan).toEqual({ records: ['aaaa', 'bbbb'], end: 10 });
});

test('a boundary inside a quoted field is not a boundary', () => {
  const scan = scanCsvRecords(bytes('a,"x\ny\nz",b\nnext\n'), {
    limit: 1,
    final: false,
  });
  expect(scan).toEqual({ records: ['a,"x\ny\nz",b'], end: 12 });
});

test('escaped quotes keep the field quoted state balanced', () => {
  const scan = scanCsvRecords(bytes('a,"he said ""hi""\nthere",b\nrest\n'), {
    limit: 1,
    final: false,
  });
  expect(scan.records).toEqual(['a,"he said ""hi""\nthere",b']);
});

test('carriage returns, blank lines and a missing final newline are handled', () => {
  const scan = scanCsvRecords(bytes('a\r\n\r\nb\r\nlast'), {
    limit: Number.POSITIVE_INFINITY,
    final: true,
  });
  expect(scan).toEqual({ records: ['a', 'b', 'last'], end: 12 });
});

test('multi-byte text is decoded per record and invalid UTF-8 is refused', () => {
  expect(
    scanCsvRecords(bytes('é,日本\nñ\n'), {
      limit: Number.POSITIVE_INFINITY,
      final: true,
    }).records
  ).toEqual(['é,日本', 'ñ']);
  expect(() =>
    scanCsvRecords(new Uint8Array([0x61, 0xff, 0x0a]), {
      limit: 1,
      final: true,
    })
  ).toThrow('The file is not valid UTF-8 text.');
});

test('an unterminated quote at the end of the file and an oversized record are refused', () => {
  expect(() =>
    scanCsvRecords(bytes('a,"open\nstill'), { limit: 1, final: true })
  ).toThrow('The CSV ends inside a quoted field.');
  expect(() =>
    scanCsvRecords(bytes(`${'x'.repeat(MAX_RECORD_BYTES + 1)}\n`), {
      limit: 1,
      final: true,
    })
  ).toThrow(CatalogueSourceError);
  expect(() =>
    scanCsvRecords(bytes('no newline in a partial range'), {
      limit: 1,
      final: false,
    })
  ).toThrow('oversized record');
});

test('the header is read from the first line and waits for a newline while more may come', () => {
  expect(readCsvHeader(bytes('Id,Position'), false)).toEqual({ state: 'more' });
  expect(readCsvHeader(bytes('Id,Position'), true)).toEqual({
    state: 'ready',
    record: 'Id,Position',
  });
  expect(readCsvHeader(bytes('Id,Position\r\nrow\n'), false)).toEqual({
    state: 'ready',
    record: 'Id,Position',
  });
  expect(readCsvHeader(bytes('\n'), true)).toEqual({
    state: 'ready',
    record: undefined,
  });
});
