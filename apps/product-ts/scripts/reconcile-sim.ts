export type ReconcileAction = 'reuse' | 'create' | 'recreate';

export type ReconcileDeviceIdentity = {
  readonly deviceTypeIdentifier: string;
  readonly runtimeIdentifier: string;
};

export function reconcileAction(
  spec: {
    readonly deviceType: string;
    readonly runtime: string;
  },
  existing: ReconcileDeviceIdentity | undefined,
  opts?: { readonly dataPresent?: boolean }
): ReconcileAction {
  if (existing === undefined) return 'create';
  if (opts?.dataPresent === false) return 'recreate';
  if (
    existing.deviceTypeIdentifier === spec.deviceType &&
    existing.runtimeIdentifier === spec.runtime
  ) {
    return 'reuse';
  }
  return 'recreate';
}
