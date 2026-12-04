import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isJsonRecord, parseShape } from '@libs/infra-server-ts/wire-shape';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import {
  CREDENTIAL_ENV,
  varFiles as filesOf,
  GLOBAL_STACKS,
  STACKS,
  type Stack,
  type Target,
} from '@libs/infra-shared-ts/tofu-command';
import { resolvedVarFiles } from '@libs/infra-shared-ts/tofu-var-files';

const STACKS_DIR = join(
  import.meta.dirname,
  '../../infra-shared-ts/tofu/stacks'
);

type VariableBlock = {
  readonly name: string;
  readonly hasDefault: boolean;
};

function fromWrapper(stack: Stack): Set<string> {
  const names = Object.keys(CREDENTIAL_ENV[stack])
    .filter((key) => key.startsWith('TF_VAR_'))
    .map((key) => key.slice('TF_VAR_'.length));
  return new Set([...names, 'infisical_token']);
}

function variableBlocks(stack: string): VariableBlock[] {
  const dir = join(STACKS_DIR, stack);
  const blocks: VariableBlock[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.tf')) continue;
    const hcl = readFileSync(join(dir, file), 'utf8');
    for (const block of hcl.split(/^variable "/m).slice(1)) {
      const name = block.slice(0, block.indexOf('"'));
      const bodyEnd = block.search(/^}/m);
      const body = bodyEnd === -1 ? block : block.slice(0, bodyEnd);
      blocks.push({
        name,
        hasDefault: /^ {2}default\s*=/m.test(body),
      });
    }
  }
  return blocks;
}

function requiredVariables(stack: string): string[] {
  return variableBlocks(stack)
    .filter((block) => !block.hasDefault)
    .map((block) => block.name);
}

const RESOLVED = resolvedVarFiles();

function keysOf(file: string): string[] {
  const text = RESOLVED.get(file);
  if (text === undefined) throw new Error(`no resolved var file ${file}`);
  const parsed: unknown = JSON.parse(text);
  return Object.keys(parseShape(isJsonRecord, parsed, file));
}

function varFiles(stack: Stack): { label: string; keys: readonly string[] }[] {
  const targets: Target[] = GLOBAL_STACKS.includes(stack)
    ? [{ stack, env: null }]
    : Object.keys(ENV_FILES).map((env) => ({ stack, env }));
  return targets.map((target) => ({
    label: target.env ?? 'global',
    keys: filesOf(target).flatMap(keysOf),
  }));
}

describe('stack variables', () => {
  for (const stack of STACKS) {
    for (const { label, keys } of varFiles(stack)) {
      test(`${stack} (${label}): every required variable is set`, () => {
        const supplied = new Set([...keys, ...fromWrapper(stack)]);
        const missing = requiredVariables(stack).filter(
          (name) => !supplied.has(name)
        );
        expect(missing).toEqual([]);
      });

      // regression: tofu-var-file-undeclared
      test(`${stack} (${label}): every var-file key is declared`, () => {
        const declared = new Set(
          variableBlocks(stack).map((block) => block.name)
        );
        const undeclared = keys.filter((name) => !declared.has(name)).sort();
        expect(undeclared).toEqual([]);
      });
    }
  }
});
