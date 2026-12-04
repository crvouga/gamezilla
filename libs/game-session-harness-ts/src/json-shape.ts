export type JsonCheck = (value: unknown) => boolean;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const isString: JsonCheck = (value) => typeof value === 'string';
export const isNumber: JsonCheck = (value) => typeof value === 'number';

export function nullable(check: JsonCheck): JsonCheck {
  return (value) => value === null || check(value);
}

export function optional(check: JsonCheck): JsonCheck {
  return (value) => value === undefined || check(value);
}

export function listOf(check: JsonCheck): JsonCheck {
  return (value) => Array.isArray(value) && value.every((item) => check(item));
}

export function shapeOf(
  fields: Readonly<Record<string, JsonCheck>>
): JsonCheck {
  return (value) =>
    isRecord(value) &&
    Object.entries(fields).every(([key, check]) => check(value[key]));
}

export const isBoolean: JsonCheck = (value) => typeof value === 'boolean';

export function recordOf(check: JsonCheck): JsonCheck {
  return (value) =>
    isRecord(value) && Object.values(value).every((item) => check(item));
}
