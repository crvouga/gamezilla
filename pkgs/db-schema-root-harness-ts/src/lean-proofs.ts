// @io-wall-ok filesystem environment
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { capture } from '@pkgs/os-server-ts/command';
import { FORMAL_ROOT, type Toolchain, WORK_ROOT } from './toolchain';

export const LEAN_ROOT = join(FORMAL_ROOT, 'lean');
export const LEAN_BUILD_DIR = join(WORK_ROOT, 'lean-build');
export const ROOT_MODULE = 'dbschema';
export const ALLOWED_AXIOMS: readonly string[] = [
  'propext',
  'Classical.choice',
  'Quot.sound',
];

export type LeanRun = {
  readonly ok: boolean;
  readonly output: string;
};

const MODULE_WALK_LIMIT = 10_000;

type ModuleFrame = {
  readonly module: string;
  readonly dependencies: readonly string[];
  next: number;
};

function moduleFile(module: string): string {
  return join(LEAN_ROOT, `${module.replaceAll('.', '/')}.lean`);
}

export function moduleImports(source: string): readonly string[] {
  return [...source.matchAll(/^import\s+([A-Za-z0-9_.]+)\s*$/gm)].map((match) =>
    present(match[1], 'imported module')
  );
}

export function modulesInBuildOrder(
  root: string = ROOT_MODULE,
  read: (module: string) => string = (module) =>
    readFileSync(moduleFile(module), 'utf8')
): readonly string[] {
  const order: string[] = [];
  const visiting = new Set<string>();
  const stack: ModuleFrame[] = [];
  const enter = (module: string): void => {
    if (order.includes(module)) return;
    if (visiting.has(module)) throw new Error(`import cycle at ${module}`);
    visiting.add(module);
    const dependencies = moduleImports(read(module)).filter((dependency) =>
      dependency.startsWith(ROOT_MODULE)
    );
    stack.push({ module, dependencies, next: 0 });
  };
  enter(root);
  for (let step = 0; step < MODULE_WALK_LIMIT && stack.length > 0; step++) {
    const frame = present(stack.at(-1), 'module import frame');
    const dependency = frame.dependencies[frame.next];
    if (dependency !== undefined) {
      frame.next += 1;
      enter(dependency);
      continue;
    }
    stack.pop();
    visiting.delete(frame.module);
    order.push(frame.module);
  }
  if (stack.length > 0)
    throw new Error(`module imports exceed ${String(MODULE_WALK_LIMIT)} steps`);
  return order;
}

function leanEnv(toolchain: Toolchain): NodeJS.ProcessEnv {
  return {
    ...process.env,
    LEAN_PATH: [LEAN_BUILD_DIR, join(toolchain.leanHome, 'lib', 'lean')].join(
      delimiter
    ),
  };
}

function leanBinary(toolchain: Toolchain): string {
  return join(toolchain.leanHome, 'bin', 'lean');
}

export function sourceModules(): readonly string[] {
  return modulesInBuildOrder();
}

export function buildLean(
  toolchain: Toolchain,
  extraRoots: readonly string[] = []
): LeanRun {
  mkdirSync(join(LEAN_BUILD_DIR, ROOT_MODULE), { recursive: true });
  const modules = [
    ...new Set([
      ...modulesInBuildOrder(),
      ...extraRoots.flatMap((root) => modulesInBuildOrder(root)),
    ]),
  ];
  for (const module of modules) {
    const target = join(LEAN_BUILD_DIR, `${module.replaceAll('.', '/')}.olean`);
    mkdirSync(dirname(target), { recursive: true });
    const result = capture(
      leanBinary(toolchain),
      ['-R', LEAN_ROOT, '-o', target, moduleFile(module)],
      { cwd: LEAN_ROOT, env: leanEnv(toolchain), timeoutMs: 300_000 }
    );
    const text = `${result.stdout}${result.stderr}`;
    if (result.status !== 0 || text.trim().length > 0) {
      return { ok: false, output: `${module}:\n${text}` };
    }
  }
  return { ok: true, output: '' };
}

export function runLeanFile(
  toolchain: Toolchain,
  file: string,
  args: readonly string[] = []
): {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
} {
  return capture(leanBinary(toolchain), [...args, file], {
    cwd: LEAN_ROOT,
    env: leanEnv(toolchain),
    timeoutMs: 300_000,
  });
}

export function printAxioms(
  toolchain: Toolchain,
  theorems: readonly string[]
): ReadonlyMap<string, readonly string[]> {
  mkdirSync(WORK_ROOT, { recursive: true });
  const file = join(WORK_ROOT, 'axioms.lean');
  const source = [
    `import ${ROOT_MODULE}`,
    ...theorems.map((name) => `#print axioms ${name}`),
  ].join('\n');
  writeFileSync(file, `${source}\n`);
  const result = runLeanFile(toolchain, file);
  if (result.status !== 0) {
    throw new Error(
      `lean rejected the axiom probe:\n${result.stdout}${result.stderr}`
    );
  }
  const axioms = new Map<string, readonly string[]>();
  for (const line of result.stdout.split('\n')) {
    const withList = /^'([^']+)' depends on axioms: \[(.*)\]$/.exec(line);
    if (withList !== null) {
      axioms.set(
        present(withList[1], 'theorem name'),
        present(withList[2], 'axiom list')
          .split(',')
          .map((axiom) => axiom.trim())
          .filter((axiom) => axiom.length > 0)
      );
      continue;
    }
    const none = /^'([^']+)' does not depend on any axioms$/.exec(line);
    if (none !== null) axioms.set(present(none[1], 'theorem name'), []);
  }
  return axioms;
}

export function runVectorGenerator(toolchain: Toolchain): string {
  const result = runLeanFile(
    toolchain,
    join(LEAN_ROOT, 'dbschema', 'vectors.lean'),
    ['--run']
  );
  if (result.status !== 0 || result.stderr.trim().length > 0) {
    throw new Error(`vector generation failed:\n${result.stderr}`);
  }
  return result.stdout;
}

export function forbiddenLeanConstructs(source: string): readonly string[] {
  const code = source.replace(/\/-[\s\S]*?-\//g, '').replace(/--.*$/gm, '');
  const found: string[] = [];
  for (const word of [
    'sorry',
    'admit',
    'axiom',
    'native_decide',
    'unsafe',
    'partial',
    'opaque',
    'implemented_by',
    'extern',
    'macro',
    'elab',
    'syntax',
    'set_option',
  ]) {
    if (
      new RegExp(`(^|[^A-Za-z0-9_'.])${word}([^A-Za-z0-9_']|$)`, 'm').test(code)
    )
      found.push(word);
  }
  return found;
}
