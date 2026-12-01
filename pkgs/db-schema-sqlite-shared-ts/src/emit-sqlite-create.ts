import { planClient } from '@pkgs/db-schema-root-shared-ts/plan-client';
import type {
  IntrospectedCatalog,
  Schema,
} from '@pkgs/db-schema-root-shared-ts/types';
import { emitClientOperation } from './emit';

export function emitSqliteCreateStatements(schema: Schema): readonly string[] {
  const emptyCatalog: IntrospectedCatalog = {
    tables: new Map(),
    indexes: [],
    allTableNames: new Set(),
  };
  const plan = planClient(schema._declared, emptyCatalog);
  if (!plan.ok) {
    const detail = plan.drift.map((d) => `${d.path}: ${d.message}`).join('\n');
    throw new Error(`emitSqliteCreateStatements drift:\n${detail}`);
  }
  return plan.operations.map((op) => emitClientOperation(op).sql);
}
