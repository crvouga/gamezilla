export function entityStoreId(
  namespace: string,
  type: string,
  externalId: string
): string {
  return `${namespace}/${type}/${externalId}`;
}
