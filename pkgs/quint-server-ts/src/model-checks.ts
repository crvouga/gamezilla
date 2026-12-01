// @io-wall-ok filesystem

import { test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { modelShapeIssues } from '@pkgs/quint-shared-ts/shape';
import { formatModelShapeIssue } from '@pkgs/quint-shared-ts/shape-model';
import type { RecordObligation } from './model-evidence';
import { decide } from './model-evidence';
import { typecheck } from './typecheck';

const TYPECHECK_TIMEOUT_MS = 30_000;

export type ModelChecksInput = {
  readonly specPath: string;
  readonly record: RecordObligation;
};

export function registerModelChecks(input: ModelChecksInput): void {
  const { specPath, record } = input;
  test('has a valid aggregate shape', () =>
    decide({
      record,
      id: 'shape',
      layer: 'specification',
      body: () => {
        const found = modelShapeIssues(
          readFileSync(specPath, 'utf8'),
          specPath
        );
        if (found.length > 0) {
          throw new Error(
            found
              .map((item) => formatModelShapeIssue(specPath, item))
              .join('\n')
          );
        }
        return undefined;
      },
    }));
  test(
    'type checks',
    () =>
      decide({
        record,
        id: 'typecheck',
        layer: 'specification',
        body: () => {
          const result = typecheck(specPath);
          if (!result.ok) throw new Error(result.output);
          return undefined;
        },
      }),
    TYPECHECK_TIMEOUT_MS
  );
}
