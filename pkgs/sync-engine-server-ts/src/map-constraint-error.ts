import type { MutationFailure } from '@pkgs/sync-engine-shared-ts/mutations-types';

export type ConstraintErrorMap = Readonly<
  Record<string, { readonly code: string; readonly message: string }>
>;

export function mapConstraintError(
  e: unknown,
  constraintErrors: ConstraintErrorMap | undefined
): MutationFailure | undefined {
  if (constraintErrors === undefined) return undefined;
  const info = readPgConstraint(e);
  if (info === undefined) return undefined;
  const mapped = constraintErrors[info.constraint];
  if (mapped === undefined) return undefined;
  return {
    rule: info.constraint,
    code: mapped.code,
    message: mapped.message,
  };
}

type PgConstraintInfo = {
  readonly code: string;
  readonly constraint: string;
};

function stringField(record: object, key: string): string | undefined {
  const value: unknown = Reflect.get(record, key);
  return typeof value === 'string' ? value : undefined;
}

function readPgConstraint(e: unknown): PgConstraintInfo | undefined {
  if (e === null || typeof e !== 'object') return undefined;
  const code = stringField(e, 'errno') ?? stringField(e, 'code');
  if (code !== '23505') return undefined;
  const constraint =
    stringField(e, 'constraint') ?? stringField(e, 'constraint_name');
  if (constraint === undefined || constraint.length === 0) return undefined;
  return { code, constraint };
}
