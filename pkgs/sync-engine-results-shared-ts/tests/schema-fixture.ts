import type { StandardSchemaV1 } from '@standard-schema/spec';

export function schema<T>(
  accepts: (value: unknown) => value is T
): StandardSchemaV1<unknown, T> {
  return {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value) =>
        accepts(value)
          ? { value }
          : { issues: [{ message: 'rejected by the test schema' }] },
    },
  };
}

export const numberSchema = schema(
  (value): value is number => typeof value === 'number'
);

export const idParams = schema(
  (value): value is { readonly id: string } =>
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { id?: unknown }).id === 'string'
);
