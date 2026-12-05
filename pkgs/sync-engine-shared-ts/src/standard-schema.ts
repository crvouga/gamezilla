import type { StandardSchemaV1 } from '@standard-schema/spec';
import { blobRefusal, isBlobRefusalCode } from './failures';
import type { MutationFailure } from './mutations-types';

export type ParseOk<T> = { readonly ok: true; readonly value: T };
export type ParseFail = {
  readonly ok: false;
  readonly issues: readonly StandardSchemaV1.Issue[];
};
export type ParseResult<T> = ParseOk<T> | ParseFail;

export async function parseStandardSchema<T>(
  schema: StandardSchemaV1<unknown, T>,
  value: unknown
): Promise<ParseResult<T>> {
  let result = schema['~standard'].validate(value);
  if (result instanceof Promise) {
    result = await result;
  }
  if (result.issues) {
    return { ok: false, issues: result.issues };
  }
  return { ok: true, value: result.value };
}

export function schemaIssuesToFailures(
  issues: readonly StandardSchemaV1.Issue[],
  mutationName: string
): MutationFailure[] {
  return issues.map((issue) => {
    const refusal = isBlobRefusalCode(issue.message)
      ? blobRefusal(issue.message)
      : null;
    return {
      rule: mutationName,
      code: refusal?.code ?? 'INVALID_ARGS',
      message: refusal?.message ?? issue.message,
      ...(issue.path !== undefined ? { meta: { path: issue.path } } : {}),
    };
  });
}

function isEmptyRecord(value: unknown): value is Record<string, never> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}

export const emptyObjectSchema: StandardSchemaV1<
  Record<string, never>,
  Record<string, never>
> = {
  '~standard': {
    version: 1,
    vendor: 'sync-engine',
    validate(value) {
      if (isEmptyRecord(value)) {
        return { value };
      }
      if (
        value === undefined ||
        value === null ||
        (typeof value === 'object' && !Array.isArray(value))
      ) {
        return { value: {} };
      }
      return {
        issues: [{ message: 'Expected an object' }],
      };
    },
  },
};

export class InvalidQueryParams extends Error {
  constructor(queryName: string, detail: string) {
    super(`Query ${queryName}: invalid parameters — ${detail}`);
    this.name = 'InvalidQueryParams';
  }
}

export function parseParamsSync(
  def: {
    readonly name: string;
    readonly params?: StandardSchemaV1<unknown, unknown> | undefined;
  },
  params: unknown
): unknown {
  if (def.params === undefined) return params;
  const result = def.params['~standard'].validate(params);
  if (result instanceof Promise)
    throw new InvalidQueryParams(
      def.name,
      'the parameter schema must validate synchronously'
    );
  if (result.issues)
    throw new InvalidQueryParams(
      def.name,
      result.issues.map((issue) => issue.message).join('; ')
    );
  return result.value;
}
