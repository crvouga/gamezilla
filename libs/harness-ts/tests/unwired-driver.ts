import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

export const unwired = (): never => {
  throw new Error('Unexpected driver call');
};

export function unwiredDriverNode(
  overrides: Partial<DriverNode> = {}
): DriverNode {
  return {
    get: unwired,
    attribute: unwired,
    tap: unwired,
    tapAt: unwired,
    drag: unwired,
    layout: unwired,
    input: unwired,
    selectFile: unwired,
    clear: unwired,
    key: unwired,
    scroll: unwired,
    wait: unwired,
    expect: { visible: unwired, hidden: unwired, text: unwired },
    isVisible: unwired,
    text: unwired,
    ...overrides,
  };
}

export function unwiredDriver(overrides: Partial<Driver> = {}): Driver {
  return {
    kind: 'script',
    launch: unwired,
    close: unwired,
    get: unwired,
    key: unwired,
    snapshotHtml: unwired,
    ...overrides,
  };
}
