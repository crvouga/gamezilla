import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  formatNotationRecord,
  type NumberlinkRecord,
  parseNotationRecords,
} from './numberlink-notation-records';
import type { Cell, NumberlinkIssue, Validation } from './numberlink-types';

export const NUMBERLINK_NOTATION_VERSION = 'NL1';
export const PAIR_LETTERS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const MAX_LENGTH = 2048;
const MIN_SIZE = 2;
const MAX_SIZE = 20;

export type NotationPair = {
  readonly letter: string;
  readonly endpoints: readonly [Cell, Cell];
};

export type NumberlinkNotation = {
  readonly width: number;
  readonly height: number;
  readonly pairs: readonly NotationPair[];
  readonly records: readonly NumberlinkRecord[];
};

type Refusal = { readonly valid: false; readonly issues: NumberlinkIssue[] };

function refuse(code: string, message: string): Refusal {
  return { valid: false, issues: [{ code, message }] };
}

export function isNumberlinkNotation(text: string): boolean {
  return text.startsWith('NL');
}

type Row = { readonly width: number; readonly letters: [string, number][] };

const ROW_TOKEN = /[1-9][0-9]*|[A-Za-z]/gu;
const EMPTY_RUN = /^[1-9][0-9]*$/u;

function notACell(text: string, index: number, row: number): Refusal {
  const char = present(text[index], 'text[index]');
  return refuse(
    'notation_syntax',
    `Row ${row + 1}: "${char}" is not a cell. Write empty runs as 1 to 20 and endpoints as letters.`
  );
}

function parseRow(text: string, row: number): Validation<Row> {
  const letters: [string, number][] = [];
  let x = 0;
  let cursor = 0;
  for (const token of text.matchAll(ROW_TOKEN)) {
    if (token.index !== cursor) return notACell(text, cursor, row);
    const symbol = present(token[0], 'token[0]');
    cursor = token.index + symbol.length;
    if (EMPTY_RUN.test(symbol)) x += Number(symbol);
    else {
      letters.push([symbol, x]);
      x += 1;
    }
    if (x > MAX_SIZE)
      return refuse(
        'notation_bounds',
        `Row ${row + 1} is wider than ${MAX_SIZE} cells.`
      );
  }
  if (cursor !== text.length) return notACell(text, cursor, row);
  return { valid: true, value: { width: x, letters } };
}

function addEndpoint(
  found: Map<string, Cell[]>,
  letter: string,
  cell: Cell
): Refusal | undefined {
  const cells = found.get(letter);
  if (cells !== undefined) {
    cells.push(cell);
    return undefined;
  }
  const expected = PAIR_LETTERS[found.size];
  if (letter !== expected)
    return refuse(
      'notation_pairs',
      `Name pairs in reading order: the next new pair is ${expected}, not ${letter}.`
    );
  found.set(letter, [cell]);
  return undefined;
}

function parseRows(texts: readonly string[]): Validation<Row[]> {
  if (texts.length < MIN_SIZE || texts.length > MAX_SIZE)
    return refuse(
      'notation_bounds',
      `Use ${MIN_SIZE} to ${MAX_SIZE} rows, not ${texts.length}.`
    );
  const rows: Row[] = [];
  for (const [index, text] of texts.entries()) {
    const row = parseRow(text, index);
    if (!row.valid) return row;
    const width = rows[0]?.width ?? row.value.width;
    if (row.value.width < MIN_SIZE || row.value.width !== width)
      return refuse(
        'notation_bounds',
        `Row ${index + 1} is ${row.value.width} cells wide; every row needs the same width, from ${MIN_SIZE} to ${MAX_SIZE} cells.`
      );
    rows.push(row.value);
  }
  return { valid: true, value: rows };
}

function pairsOf(rows: readonly Row[]): Validation<NotationPair[]> {
  const found = new Map<string, Cell[]>();
  for (const [y, row] of rows.entries())
    for (const [letter, x] of row.letters) {
      const refusal = addEndpoint(found, letter, { x, y });
      if (refusal !== undefined) return refusal;
    }
  const pairs: NotationPair[] = [];
  for (const [letter, cells] of found) {
    if (cells.length !== 2)
      return refuse(
        'notation_pairs',
        `Pair ${letter} needs exactly two endpoints, not ${cells.length}.`
      );
    pairs.push({
      letter,
      endpoints: [present(cells[0], 'cells[0]'), present(cells[1], 'cells[1]')],
    });
  }
  if (pairs.length === 0)
    return refuse('notation_pairs', 'Place at least one pair of endpoints.');
  return { valid: true, value: pairs };
}

function versionOf(text: string): Validation<string> {
  const match = /^NL(\d{1,4}):/.exec(text);
  if (match === null)
    return refuse(
      'notation_syntax',
      'Start the notation with NL1: followed by the rows.'
    );
  if (match[0] !== `${NUMBERLINK_NOTATION_VERSION}:`)
    return refuse(
      'notation_version',
      'This puzzle was written for a newer version of Numberlink. Update the app or choose another puzzle.'
    );
  return { valid: true, value: text.slice(match[0].length) };
}

export function parseNumberlinkNotation(
  text: string
): Validation<NumberlinkNotation> {
  if (typeof text !== 'string' || text.length > MAX_LENGTH)
    return refuse(
      'notation_bounds',
      `Keep the notation within ${MAX_LENGTH} characters.`
    );
  const body = versionOf(text);
  if (!body.valid) return body;
  const [board = '', ...recordTexts] = body.value.split(';');
  const rows = parseRows(board.split('/'));
  if (!rows.valid) return rows;
  const pairs = pairsOf(rows.value);
  if (!pairs.valid) return pairs;
  const width = present(rows.value[0], 'rows.value[0]').width;
  const height = rows.value.length;
  const endpoints = new Set(
    pairs.value.flatMap((pair) =>
      pair.endpoints.map((cell) => `${cell.x},${cell.y}`)
    )
  );
  const records = parseNotationRecords(recordTexts, {
    width,
    height,
    endpoints,
  });
  if (!records.valid) return records;
  return {
    valid: true,
    value: { width, height, pairs: pairs.value, records: records.value },
  };
}

function letterGrid(notation: NumberlinkNotation): string[] {
  const grid = new Array<string>(notation.width * notation.height).fill('');
  for (const pair of notation.pairs)
    for (const cell of pair.endpoints)
      grid[cell.y * notation.width + cell.x] = pair.letter;
  return grid;
}

function formatRow(cells: readonly string[]): string {
  let text = '';
  let run = 0;
  for (const cell of cells) {
    if (cell === '') run += 1;
    else {
      text += `${run > 0 ? run : ''}${cell}`;
      run = 0;
    }
  }
  return run > 0 ? `${text}${run}` : text;
}

export function formatNumberlinkNotation(notation: NumberlinkNotation): string {
  const grid = letterGrid(notation);
  const rows = Array.from({ length: notation.height }, (_, y) =>
    formatRow(grid.slice(y * notation.width, (y + 1) * notation.width))
  );
  const text = [
    `${NUMBERLINK_NOTATION_VERSION}:${rows.join('/')}`,
    ...notation.records.map(formatNotationRecord),
  ].join(';');
  const reread = parseNumberlinkNotation(text);
  if (!reread.valid || shapeOf(reread.value) !== shapeOf(notation))
    throw new Error('Cannot write a Numberlink board outside NL1');
  return text;
}

function shapeOf(notation: NumberlinkNotation): string {
  return JSON.stringify([
    notation.width,
    notation.height,
    notation.pairs.map((pair) => [
      pair.letter,
      pair.endpoints.map((cell) => [cell.x, cell.y]),
    ]),
    notation.records.map(formatNotationRecord),
  ]);
}

function overlay(record: NumberlinkRecord): [Cell, string][] {
  if (record.kind === 'bridge') return record.cells.map((cell) => [cell, '+']);
  if (record.kind === 'teleport')
    return record.links.flatMap((link) => link.map((cell) => [cell, '@']));
  if (record.kind === 'item')
    return record.items.map((item) => [item.cell, '*']);
  return [];
}

export function numberlinkAsciiBoard(notation: NumberlinkNotation): string {
  const grid = letterGrid(notation).map((cell) => (cell === '' ? '.' : cell));
  for (const record of notation.records)
    for (const [cell, mark] of overlay(record))
      grid[cell.y * notation.width + cell.x] = mark;
  const rows = Array.from({ length: notation.height }, (_, y) =>
    grid.slice(y * notation.width, (y + 1) * notation.width).join('')
  );
  return [...rows, ...notation.records.map(formatNotationRecord)].join('\n');
}
