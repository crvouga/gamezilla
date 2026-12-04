import { isRecord, type JsonRecord } from './json-narrow';

export function parseWorkflowYaml(source: string, what: string): JsonRecord {
  const parsed: unknown = Bun.YAML.parse(source);
  if (!isRecord(parsed)) throw new TypeError(`${what} must be a YAML mapping`);
  return parsed;
}

export function recordEntries(
  value: unknown,
  what: string
): [string, unknown][] {
  if (!isRecord(value)) throw new TypeError(`${what} must be a mapping`);
  return Object.entries(value);
}

export function listItems(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`${what} must be a list`);
  return value;
}

export function fieldOf(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}
