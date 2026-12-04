import type {
  Inventory,
  InventoryItem,
} from '@pkgs/ui-testing-root-shared-ts/inventory';

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isInventoryItem(value: unknown): value is InventoryItem {
  return (
    isObject(value) &&
    typeof Reflect.get(value, 'testId') === 'string' &&
    typeof Reflect.get(value, 'structuralPath') === 'string' &&
    isOptionalString(Reflect.get(value, 'role')) &&
    isOptionalString(Reflect.get(value, 'accessibleName')) &&
    isOptionalString(Reflect.get(value, 'text'))
  );
}

function isStringList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isItemList(value: unknown): value is readonly InventoryItem[] {
  return Array.isArray(value) && value.every(isInventoryItem);
}

export function isInventory(value: unknown): value is Inventory {
  return (
    isObject(value) &&
    isItemList(Reflect.get(value, 'pressables')) &&
    isItemList(Reflect.get(value, 'inputs')) &&
    typeof Reflect.get(value, 'canGoBack') === 'boolean' &&
    isNullableString(Reflect.get(value, 'screen')) &&
    isStringList(Reflect.get(value, 'errors'))
  );
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === 'string';
}
