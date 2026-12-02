export const MAX_RECORD_BYTES = 64_000;

const NEWLINE = 0x0a;
const QUOTE = 0x22;
const RETURN = 0x0d;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

export class CatalogueSourceError extends Error {}

export type CsvScan = {
  readonly records: readonly string[];
  readonly end: number;
};

export type CsvScanOptions = {
  readonly limit: number;
  readonly final: boolean;
};

function oversized(): CatalogueSourceError {
  return new CatalogueSourceError('The CSV contains an oversized record.');
}

function decodeRecord(
  bytes: Uint8Array,
  start: number,
  end: number
): string | null {
  const stop = end > start && bytes[end - 1] === RETURN ? end - 1 : end;
  try {
    const text = UTF8.decode(bytes.subarray(start, stop));
    return text.trim().length === 0 ? null : text;
  } catch {
    throw new CatalogueSourceError('The file is not valid UTF-8 text.');
  }
}

function closingRecords(
  bytes: Uint8Array,
  scan: { readonly start: number; readonly quoted: boolean },
  final: boolean
): readonly string[] {
  if (!final) throw oversized();
  if (scan.quoted)
    throw new CatalogueSourceError('The CSV ends inside a quoted field.');
  const last = decodeRecord(bytes, scan.start, bytes.length);
  return last === null ? [] : [last];
}

export function scanCsvRecords(
  bytes: Uint8Array,
  options: CsvScanOptions
): CsvScan {
  const records: string[] = [];
  let quoted = false;
  let start = 0;
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index];
    if (byte === QUOTE) quoted = !quoted;
    if (byte === NEWLINE && !quoted) {
      const record = decodeRecord(bytes, start, index);
      if (record !== null) records.push(record);
      start = index + 1;
      if (start >= options.limit) return { records, end: start };
      continue;
    }
    if (index - start >= MAX_RECORD_BYTES) throw oversized();
  }
  records.push(...closingRecords(bytes, { start, quoted }, options.final));
  return { records, end: bytes.length };
}

export function catalogueHeaderOf(record: string): string {
  return record.replace(/^﻿/, '');
}

export type CatalogueHeaderSource = {
  readonly name: string;
  readonly acceptsHeader: (columns: readonly string[]) => boolean;
};

export function verifiedCatalogueHeader(
  source: CatalogueHeaderSource,
  record: string | undefined
): string {
  if (record === undefined)
    throw new CatalogueSourceError('The selected CSV is empty.');
  const header = catalogueHeaderOf(record);
  if (!source.acceptsHeader(header.split(',')))
    throw new CatalogueSourceError(
      `Choose a ${source.name} CSV with its original header.`
    );
  return header;
}

export type HeaderRead =
  | { readonly state: 'more' }
  | { readonly state: 'ready'; readonly record: string | undefined };

export function readCsvHeader(bytes: Uint8Array, final: boolean): HeaderRead {
  const end = bytes.indexOf(NEWLINE);
  if (end < 0 && !final) {
    if (bytes.length > MAX_RECORD_BYTES) throw oversized();
    return { state: 'more' };
  }
  const record = decodeRecord(bytes, 0, end < 0 ? bytes.length : end);
  return { state: 'ready', record: record ?? undefined };
}
