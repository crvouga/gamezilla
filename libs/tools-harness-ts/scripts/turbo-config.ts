// @io-wall-ok filesystem
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type JsonRecord = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type TurboTask = {
  readonly dependsOn?: readonly string[];
  readonly inputs?: readonly string[];
  readonly outputs?: readonly string[];
  readonly env?: readonly string[];
  readonly passThroughEnv?: readonly string[];
  readonly with?: readonly string[];
  readonly cache?: boolean;
  readonly persistent?: boolean;
  readonly interactive?: boolean;
  readonly interruptible?: boolean;
  readonly outputLogs?: string;
};
export type TurboTasks = Readonly<Record<string, TurboTask>>;

export type TurboFile = {
  readonly extends?: readonly string[];
  readonly globalDependencies?: readonly string[];
  readonly globalEnv?: readonly string[];
  readonly globalPassThroughEnv?: readonly string[];
  readonly tasks?: TurboTasks;
};

export type PackageTurboFile = {
  readonly name: string;
  readonly dir: string;
  readonly file: TurboFile;
};

const REPO_ROOT = join(import.meta.dirname, '../../..');
const TIERS = ['apps', 'libs', 'pkgs'] as const;
const EXTENDS = '$TURBO_EXTENDS$';

const TASK_LIST_FIELDS = [
  'dependsOn',
  'inputs',
  'outputs',
  'env',
  'passThroughEnv',
  'with',
] as const;
const TASK_BOOLEAN_FIELDS = [
  'cache',
  'persistent',
  'interactive',
  'interruptible',
] as const;

function isOptionalStringList(value: unknown): boolean {
  return (
    value === undefined ||
    (Array.isArray(value) && value.every((item) => typeof item === 'string'))
  );
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isTurboTask(value: unknown): value is TurboTask {
  return (
    isRecord(value) &&
    TASK_LIST_FIELDS.every((field) => isOptionalStringList(value[field])) &&
    TASK_BOOLEAN_FIELDS.every((field) => isOptionalBoolean(value[field])) &&
    isOptionalString(value['outputLogs'])
  );
}

function isTurboTaskTable(value: unknown): value is TurboTasks {
  return isRecord(value) && Object.values(value).every(isTurboTask);
}

function isTurboFile(value: unknown): value is TurboFile {
  return (
    isRecord(value) &&
    isOptionalStringList(value['extends']) &&
    isOptionalStringList(value['globalDependencies']) &&
    isOptionalStringList(value['globalEnv']) &&
    isOptionalStringList(value['globalPassThroughEnv']) &&
    (value['tasks'] === undefined || isTurboTaskTable(value['tasks']))
  );
}

function isPackageName(value: unknown): value is { readonly name: string } {
  return isRecord(value) && typeof value['name'] === 'string';
}

function readJson<T>(path: string, guard: (value: unknown) => value is T): T {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!guard(value)) throw new TypeError(`${path} has an unexpected shape`);
  return value;
}

export function readRootTurbo(root = REPO_ROOT): TurboFile {
  return readJson(join(root, 'turbo.json'), isTurboFile);
}

export function readPackageTurbos(root = REPO_ROOT): PackageTurboFile[] {
  const out: PackageTurboFile[] = [];
  for (const tier of TIERS) {
    const tierDir = join(root, tier);
    if (!existsSync(tierDir)) continue;
    for (const entry of readdirSync(tierDir).sort()) {
      const dir = `${tier}/${entry}`;
      const manifest = join(root, dir, 'package.json');
      const turbo = join(root, dir, 'turbo.json');
      if (!(existsSync(manifest) && existsSync(turbo))) continue;
      out.push({
        name: readJson(manifest, isPackageName).name,
        dir,
        file: readJson(turbo, isTurboFile),
      });
    }
  }
  return out;
}

function inheritedList(base: unknown): readonly unknown[] {
  return Array.isArray(base) ? base : [];
}

export function resolvePackageTask(
  inherited: TurboTask | undefined,
  own: TurboTask
): TurboTask {
  const merged: Record<string, unknown> = { ...inherited };
  const inheritedFields: JsonRecord = { ...inherited };
  for (const [field, value] of Object.entries(own)) {
    merged[field] =
      Array.isArray(value) && value.includes(EXTENDS)
        ? value.flatMap((item: unknown) =>
            item === EXTENDS ? inheritedList(inheritedFields[field]) : [item]
          )
        : value;
  }
  return merged;
}

export function readTurboTasks(root = REPO_ROOT): TurboTasks {
  const rootTasks = readRootTurbo(root).tasks ?? {};
  const tasks: Record<string, TurboTask> = { ...rootTasks };
  for (const { name, file } of readPackageTurbos(root))
    for (const [task, own] of Object.entries(file.tasks ?? {})) {
      const id = `${name}#${task}`;
      tasks[id] = resolvePackageTask(rootTasks[id] ?? rootTasks[task], own);
    }
  return tasks;
}

export function danglingExtends(root = REPO_ROOT): readonly string[] {
  const rootTasks = readRootTurbo(root).tasks ?? {};
  return readPackageTurbos(root).flatMap(({ name, dir, file }) =>
    Object.entries(file.tasks ?? {}).flatMap(([task, own]) => {
      const inherited = rootTasks[`${name}#${task}`] ?? rootTasks[task];
      const inheritedFields: JsonRecord = { ...inherited };
      return Object.entries(own)
        .filter(
          ([field, value]) =>
            Array.isArray(value) &&
            value.includes(EXTENDS) &&
            inheritedFields[field] === undefined
        )
        .map(
          ([field]) =>
            `${dir}/turbo.json: ${task}.${field} extends nothing — no root "${task}" defines ${field}; declare the whole definition here`
        );
    })
  );
}
