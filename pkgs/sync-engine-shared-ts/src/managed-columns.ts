import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type ManagedInsertColumns = {
  readonly id: string;
  readonly created_at: string;
  readonly updated_at: string;
};

export function managedInsertColumns(
  createId: CreateId,
  now: () => number,
  id?: string
): ManagedInsertColumns {
  const nowIso = new Date(now()).toISOString();
  return {
    id: id ?? createId(),
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export function managedUpdatedAtIso(now: () => number): string {
  return new Date(now()).toISOString();
}
