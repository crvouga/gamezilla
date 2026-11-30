export type RoleId = string;
export type PermissionKey = string;
export type LimitKey = string;

export function defineCatalog<const T extends Record<string, string>>(
  entries: T
): Readonly<T> {
  return Object.freeze({ ...entries });
}

export type CatalogValue<T extends Record<string, string>> = T[keyof T];
