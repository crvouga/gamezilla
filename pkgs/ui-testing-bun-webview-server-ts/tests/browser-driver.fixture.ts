import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

type DriverGet = (id: string, scope?: 'document') => DriverNode;

export function unused(name: string): () => never {
  return () => {
    throw new Error(`${name} is not used by this test`);
  };
}

export function fakeNode(isVisible: () => Promise<boolean>): DriverNode {
  return {
    get: unused('get'),
    attribute: unused('attribute'),
    tap: unused('tap'),
    tapAt: unused('tapAt'),
    drag: unused('drag'),
    layout: unused('layout'),
    input: unused('input'),
    selectFile: unused('selectFile'),
    clear: unused('clear'),
    key: unused('key'),
    scroll: unused('scroll'),
    wait: unused('wait'),
    isVisible,
    text: unused('text'),
    expect: {
      visible: unused('expect.visible'),
      hidden: unused('expect.hidden'),
      text: unused('expect.text'),
    },
  };
}

export function fakeDriver(
  get: DriverGet = unused('get')
): Driver & { get(id: string, scope?: 'document'): DriverNode } {
  return {
    kind: 'fake',
    launch: unused('launch'),
    close: async () => {},
    get,
    key: unused('key'),
    snapshotHtml: unused('snapshotHtml'),
  };
}

export function messageField(message: unknown, key: string): unknown {
  return typeof message === 'object' && message !== null
    ? Reflect.get(message, key)
    : undefined;
}

export function asError(value: unknown): Error {
  if (value instanceof Error) return value;
  throw new Error(`expected an Error but received ${String(value)}`);
}

export const stillLayout = {
  problems: () => [],
  settle: async () => {},
};
