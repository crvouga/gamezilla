import { CATALOGUE_UPLOAD_MAX_BYTES } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';

const MAX_RECORD_CHARACTERS = 16_000;
const ROWS_PER_PART = 250;

/** CSV record boundaries, including quoted newlines and quotes split between chunks. */
export async function* catalogueCsvRecords(
  stream: ReadableStream<Uint8Array>
): AsyncGenerator<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const state = { record: '', quoted: false };
  try {
    for (;;) {
      const next = await reader.read();
      const text = next.done
        ? decoder.decode()
        : decoder.decode(next.value, { stream: true });
      yield* consumeCsvText(state, text);
      if (next.done) break;
    }
    if (state.quoted) throw new Error('The CSV ends inside a quoted field.');
    if (state.record.trim().length > 0) yield state.record.replace(/\r$/, '');
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

type CsvState = { record: string; quoted: boolean };
function* consumeCsvText(state: CsvState, text: string): Generator<string> {
  for (const character of text) {
    if (character === '"') state.quoted = !state.quoted;
    if (character !== '\n' || state.quoted) {
      state.record += character;
      if (state.record.length > MAX_RECORD_CHARACTERS)
        throw new Error('The CSV contains an oversized record.');
      continue;
    }
    if (state.record.trim().length > 0) yield state.record.replace(/\r$/, '');
    state.record = '';
  }
}

/**
 * The file's records in parts, each led by its header, so memory and upload
 * requests stay bounded even for a whole puzzle database.
 */
export async function* catalogueCsvParts(
  stream: ReadableStream<Uint8Array>,
  source: Pick<PuzzleCatalogueSource, 'name' | 'acceptsHeader'>
): AsyncGenerator<{ csv: string; rows: number }> {
  let header: string | null = null;
  let records: string[] = [];
  const encoder = new TextEncoder();
  for await (const record of catalogueCsvRecords(stream)) {
    if (header === null) {
      header = record.replace(/^\uFEFF/, '');
      if (!source.acceptsHeader(header.split(',')))
        throw new Error(
          `Choose a ${source.name} CSV with its original header.`
        );
      continue;
    }
    records.push(record);
    if (records.length < ROWS_PER_PART) continue;
    const csv = `${header}\n${records.join('\n')}\n`;
    if (encoder.encode(csv).byteLength > CATALOGUE_UPLOAD_MAX_BYTES)
      throw new Error('The CSV contains an oversized source part.');
    yield { csv, rows: records.length };
    records = [];
  }
  if (header === null) throw new Error('The selected CSV is empty.');
  if (records.length > 0) {
    const csv = `${header}\n${records.join('\n')}\n`;
    if (encoder.encode(csv).byteLength > CATALOGUE_UPLOAD_MAX_BYTES)
      throw new Error('The CSV contains an oversized source part.');
    yield { csv, rows: records.length };
  }
}
