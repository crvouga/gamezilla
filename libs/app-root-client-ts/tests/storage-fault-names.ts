import { STORAGE_FAULTS } from '@pkgs/sql-client-root-shared-ts/storage-faults';

export type StorageFaultName = keyof typeof STORAGE_FAULTS;

function isStorageFaultName(name: string): name is StorageFaultName {
  return Object.hasOwn(STORAGE_FAULTS, name);
}

export const STORAGE_FAULT_NAMES: readonly StorageFaultName[] =
  Object.keys(STORAGE_FAULTS).filter(isStorageFaultName);
