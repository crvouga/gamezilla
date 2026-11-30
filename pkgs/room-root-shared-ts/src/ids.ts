import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export function newCommandId(createId: CreateId): string {
  return createId();
}
