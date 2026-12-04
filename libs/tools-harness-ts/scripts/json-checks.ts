import { isJsonRecord, type JsonRecord } from './json-fields';

export type Checked<T> = (value: unknown, what: string) => T;

function shapeError(what: string, expected: string): TypeError {
  return new TypeError(`${what} must be ${expected}`);
}

export const asRecord: Checked<JsonRecord> = (value, what) => {
  if (!isJsonRecord(value)) throw shapeError(what, 'a JSON object');
  return value;
};

export const asString: Checked<string> = (value, what) => {
  if (typeof value !== 'string') throw shapeError(what, 'a string');
  return value;
};

export const asNumber: Checked<number> = (value, what) => {
  if (typeof value !== 'number') throw shapeError(what, 'a number');
  return value;
};

export const asBoolean: Checked<boolean> = (value, what) => {
  if (typeof value !== 'boolean') throw shapeError(what, 'a boolean');
  return value;
};

export function asArrayOf<T>(item: Checked<T>): Checked<readonly T[]> {
  return (value, what) => {
    if (!Array.isArray(value)) throw shapeError(what, 'an array');
    return value.map((entry, index) => item(entry, `${what}[${index}]`));
  };
}

export const asStringArray: Checked<readonly string[]> = asArrayOf(asString);

export function asRecordOf<T>(
  item: Checked<T>
): Checked<Readonly<Record<string, T>>> {
  return (value, what) => {
    const record = asRecord(value, what);
    return Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [
        key,
        item(entry, `${what}.${key}`),
      ])
    );
  };
}

export const asStringMap: Checked<Readonly<Record<string, string>>> =
  asRecordOf(asString);

export function optionalField<T>(
  record: JsonRecord,
  key: string,
  item: Checked<T>,
  what: string
): T | undefined {
  const value = record[key];
  return value === undefined ? undefined : item(value, `${what}.${key}`);
}

export function requiredField<T>(
  record: JsonRecord,
  key: string,
  item: Checked<T>,
  what: string
): T {
  return item(record[key], `${what}.${key}`);
}
