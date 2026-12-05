import type { Block, Expr } from './hcl-ast';
import { parseConfig } from './hcl-parse';
import type { SourceFiles } from './infra-source';
import { basenameOf } from './infra-source';

export type Located<T> = { readonly value: T; readonly file: string };

export type Diagnostic = { readonly file: string; readonly message: string };

export type LoadedConfig = {
  readonly dir: string;
  readonly variables: ReadonlyMap<string, Located<Block>>;
  readonly locals: ReadonlyMap<string, Located<Expr>>;
  readonly outputs: ReadonlyMap<string, Located<Block>>;
  readonly resources: readonly Located<Block>[];
  readonly data: readonly Located<Block>[];
  readonly modules: readonly Located<Block>[];
  readonly imports: readonly Located<Block>[];
  readonly removed: readonly Located<Block>[];
  readonly terraform: readonly Located<Block>[];
  readonly diagnostics: readonly Diagnostic[];
  readonly header: string;
};

export function leadingComment(source: string): string {
  const lines: string[] = [];
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('#')) break;
    lines.push(line.replace(/^#\s?/, ''));
  }
  return lines.join('\n').trim();
}

type Mutable = {
  variables: Map<string, Located<Block>>;
  locals: Map<string, Located<Expr>>;
  outputs: Map<string, Located<Block>>;
  resources: Located<Block>[];
  data: Located<Block>[];
  modules: Located<Block>[];
  imports: Located<Block>[];
  removed: Located<Block>[];
  terraform: Located<Block>[];
};

type Sorter = (into: Mutable, block: Block, file: string) => void;

function named(target: (into: Mutable) => Map<string, Located<Block>>): Sorter {
  return (into, block, file) => {
    const [first] = block.labels;
    if (first !== undefined) target(into).set(first, { value: block, file });
  };
}

function collected(target: (into: Mutable) => Located<Block>[]): Sorter {
  return (into, block, file) => {
    target(into).push({ value: block, file });
  };
}

const SORTERS: ReadonlyMap<string, Sorter> = new Map<string, Sorter>([
  ['variable', named((into) => into.variables)],
  ['output', named((into) => into.outputs)],
  [
    'locals',
    (into, block, file) => {
      for (const [name, expr] of block.body.attributes) {
        into.locals.set(name, { value: expr, file });
      }
    },
  ],
  ['resource', collected((into) => into.resources)],
  ['data', collected((into) => into.data)],
  ['module', collected((into) => into.modules)],
  ['import', collected((into) => into.imports)],
  ['removed', collected((into) => into.removed)],
  ['terraform', collected((into) => into.terraform)],
]);

function sortBlock(into: Mutable, block: Block, file: string): void {
  SORTERS.get(block.type)?.(into, block, file);
}

export function loadConfig(files: SourceFiles, dir: string): LoadedConfig {
  const into: Mutable = {
    variables: new Map(),
    locals: new Map(),
    outputs: new Map(),
    resources: [],
    data: [],
    modules: [],
    imports: [],
    removed: [],
    terraform: [],
  };
  const diagnostics: Diagnostic[] = [];
  let header = '';
  for (const path of files.list(dir, '.tf')) {
    const text = files.read(path) ?? '';
    if (basenameOf(path) === 'main.tf') header = leadingComment(text);
    try {
      for (const block of parseConfig(text).blocks) {
        sortBlock(into, block, path);
      }
    } catch (error) {
      diagnostics.push({
        file: path,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { dir, ...into, diagnostics, header };
}
