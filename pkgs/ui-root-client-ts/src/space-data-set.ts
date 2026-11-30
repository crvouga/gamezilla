import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';

export function spaceDataSet(
  base: ComponentDataSet,
  testId: string | undefined
): ComponentDataSet {
  return testId === undefined ? base : { ...base, testid: testId };
}
