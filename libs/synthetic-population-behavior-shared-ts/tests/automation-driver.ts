import { expect } from 'bun:test';
import type {
  Driver,
  DriverNode,
  WaitState,
  WaitTextCondition,
} from '@pkgs/ui-testing-root-shared-ts/driver';
import type { DriverKey } from '@pkgs/ui-testing-root-shared-ts/keys';

type Surface = {
  readonly visible: Set<string>;
  readonly attributes?: Map<string, string>;
  readonly texts?: Map<string, string>;
  readonly onTap?: (id: string) => void;
  readonly onInput?: (id: string, value: string) => void;
  readonly actions: string[];
};

async function unsupported(): Promise<never> {
  throw new Error('Unexpected driver operation');
}

function unsupportedGet(): never {
  throw new Error('Unexpected driver operation');
}

const unsupportedNode: DriverNode = {
  get: unsupportedGet,
  attribute: unsupported,
  isVisible: unsupported,
  text: unsupported,
  tap: unsupported,
  tapAt: unsupported,
  drag: unsupported,
  layout: unsupported,
  input: unsupported,
  selectFile: unsupported,
  clear: unsupported,
  key: unsupported,
  scroll: unsupported,
  wait: unsupported,
  expect: { visible: unsupported, hidden: unsupported, text: unsupported },
};

/** A node whose members are unsupported unless overridden by the test. */
export function stubNode(overrides: Partial<DriverNode>): DriverNode {
  return { ...unsupportedNode, ...overrides };
}

/** A driver whose element lookup is supplied by the test. */
export function stubDriver(get: (testId: string) => DriverNode): Driver {
  return {
    kind: 'automation-contract',
    get,
    launch: unsupported,
    close: unsupported,
    key: unsupported,
    snapshotHtml: async () => null,
  };
}

/** A scripted element. Child lookups construct a new node instead of
 * recursing through a self-referencing function value. */
class ScriptedNode implements DriverNode {
  readonly tapAt = unsupported;
  readonly drag = unsupported;
  readonly layout = unsupported;
  readonly selectFile = unsupported;
  readonly clear = unsupported;
  readonly scroll = unsupported;
  readonly expect: DriverNode['expect'];

  constructor(
    private readonly id: string,
    private readonly surface: Surface
  ) {
    this.expect = {
      visible: async () => {
        expect(this.surface.visible.has(this.id)).toBe(true);
      },
      hidden: async () => {
        expect(this.surface.visible.has(this.id)).toBe(false);
      },
      text: async (text) => {
        expect(this.surface.texts?.get(this.id)).toBe(text);
      },
    };
  }

  get(testId: string): DriverNode {
    return new ScriptedNode(testId, this.surface);
  }

  async attribute(name: string): Promise<string | null> {
    return this.surface.attributes?.get(`${this.id}:${name}`) ?? null;
  }

  async isVisible(): Promise<boolean> {
    return this.surface.visible.has(this.id);
  }

  async text(): Promise<string | null> {
    return this.surface.texts?.get(this.id) ?? null;
  }

  async tap(): Promise<void> {
    expect(this.surface.visible.has(this.id)).toBe(true);
    this.surface.actions.push(this.id);
    this.surface.onTap?.(this.id);
  }

  async key(key: DriverKey): Promise<void> {
    this.surface.actions.push(`${this.id}:${key}`);
  }

  async wait(state: WaitState | WaitTextCondition): Promise<void> {
    expect(this.surface.visible.has(this.id)).toBe(state === 'visible');
  }

  async input(value: string): Promise<void> {
    this.surface.actions.push(`${this.id}:${value}`);
    this.surface.onInput?.(this.id, value);
  }
}

export function automationDriver(input: {
  visible: Set<string>;
  attributes?: Map<string, string>;
  texts?: Map<string, string>;
  onTap?: (id: string) => void;
  onInput?: (id: string, value: string) => void;
}) {
  const actions: string[] = [];
  const surface: Surface = { ...input, actions };
  const driver = stubDriver((id) => new ScriptedNode(id, surface));
  return { driver, actions };
}
