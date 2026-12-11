import { z } from 'zod';

const DATABASE_MODULE = 'module.database';
const BRANCH = { type: 'planetscale_postgres_branch', name: 'production' };
const RENAMED = [
  BRANCH,
  { type: 'planetscale_postgres_branch_role', name: 'migrate' },
  { type: 'planetscale_postgres_branch_role', name: 'app' },
  { type: 'planetscale_postgres_branch_role', name: 'obs_read' },
] as const;

const instanceSchema = z
  .object({ attributes: z.record(z.string(), z.unknown()) })
  .passthrough();
const resourceSchema = z
  .object({
    module: z.string().optional(),
    mode: z.string(),
    type: z.string(),
    name: z.string(),
    instances: z.array(instanceSchema),
  })
  .passthrough();
const stateSchema = z
  .object({
    serial: z.number().int(),
    lineage: z.string(),
    resources: z.array(resourceSchema),
  })
  .passthrough();

export type TofuState = z.infer<typeof stateSchema>;
type Resource = TofuState['resources'][number];

export function parseTofuState(text: string): TofuState {
  return stateSchema.parse(JSON.parse(text));
}

function isRenamed(
  resource: Resource,
  wanted: { readonly type: string; readonly name: string }
): boolean {
  return (
    resource.module === DATABASE_MODULE &&
    resource.mode === 'managed' &&
    resource.type === wanted.type &&
    resource.name === wanted.name
  );
}

function find(
  state: TofuState,
  wanted: { readonly type: string; readonly name: string }
): Resource | undefined {
  return state.resources.find((resource) => isRenamed(resource, wanted));
}

export function lacksProductionBranch(state: TofuState): boolean {
  return find(state, BRANCH) === undefined;
}

function databaseOf(resource: Resource): string {
  const names = new Set(
    resource.instances.map((instance) => instance.attributes['database'])
  );
  const [name] = names;
  if (names.size !== 1 || typeof name !== 'string')
    throw new Error(
      `${DATABASE_MODULE}.${resource.type}.${resource.name} has no single database in the backup`
    );
  return name;
}

function renamed(resource: Resource, database: string): Resource {
  return {
    ...resource,
    instances: resource.instances.map((instance) => ({
      ...instance,
      attributes: { ...instance.attributes, database },
    })),
  };
}

export function backupHoldsRenamedDatabase(
  backup: TofuState,
  database: string
): boolean {
  const branch = find(backup, BRANCH);
  return branch !== undefined && databaseOf(branch) !== database;
}

export function restoreRenamedDatabase(input: {
  readonly current: TofuState;
  readonly backup: TofuState;
  readonly database: string;
}): TofuState {
  const { current, backup, database } = input;
  if (backup.lineage !== current.lineage)
    throw new Error('the backup belongs to another state lineage');
  const restored = RENAMED.map((wanted) => {
    if (find(current, wanted) !== undefined)
      throw new Error(
        `${DATABASE_MODULE}.${wanted.type}.${wanted.name} is already in state`
      );
    const resource = find(backup, wanted);
    if (resource === undefined)
      throw new Error(
        `${DATABASE_MODULE}.${wanted.type}.${wanted.name} is missing from the backup`
      );
    return resource;
  });
  const previous = new Set(restored.map(databaseOf));
  if (previous.size !== 1 || previous.has(database))
    throw new Error(
      `the backup's database resources do not share one previous name other than ${database}`
    );
  return {
    ...current,
    serial: current.serial + 1,
    resources: [
      ...current.resources,
      ...restored.map((resource) => renamed(resource, database)),
    ],
  };
}
