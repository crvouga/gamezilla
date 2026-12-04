import type { JsonValue } from '@pkgs/harness-root-shared-ts/json';
import type {
  Driver,
  DriverNode,
  GestureOptions,
  ScrollDirection,
} from './driver';
import { DRIVER_KEY_TO_DOM, type DriverKey } from './keys';

export type UiOp = {
  readonly actorId: string;
  readonly op: string;
  readonly path: readonly string[];
  readonly extra: Readonly<Record<string, JsonValue>>;
};

const SCROLL_DIRECTIONS: Readonly<Record<ScrollDirection, true>> = {
  up: true,
  down: true,
  left: true,
  right: true,
};

function isDriverKey(value: string): value is DriverKey {
  return Object.hasOwn(DRIVER_KEY_TO_DOM, value);
}

function isScrollDirection(value: string): value is ScrollDirection {
  return Object.hasOwn(SCROLL_DIRECTIONS, value);
}

function keyOf(op: UiOp): DriverKey {
  const key = op.extra['key'];
  if (typeof key !== 'string') return 'enter';
  if (isDriverKey(key)) return key;
  throw new RangeError(
    `UiOp ${op.op} names unknown key ${JSON.stringify(key)}`
  );
}

function directionOf(op: UiOp): ScrollDirection {
  const direction = op.extra['direction'];
  if (typeof direction === 'string' && isScrollDirection(direction))
    return direction;
  throw new RangeError(
    `UiOp scroll needs a direction of up, down, left or right, got ${JSON.stringify(direction)}`
  );
}

function textOf(op: UiOp): string {
  const text = op.extra['text'];
  return typeof text === 'string' ? text : '';
}

function gestureOf(op: UiOp): GestureOptions {
  return op.extra['button'] === 'secondary' ? { button: 'secondary' } : {};
}

function num(op: UiOp, key: string): number {
  return Number(op.extra[key] ?? 0);
}

export function nodeAtPath(
  driver: Driver,
  path: readonly string[]
): DriverNode | null {
  const [head, ...rest] = path;
  if (head === undefined) return null;
  let node = driver.get(head);
  for (const segment of rest) node = node.get(segment);
  return node;
}

async function runNodeOp(
  node: DriverNode,
  op: UiOp,
  opts: { readonly timeoutMs: number } | undefined
): Promise<void> {
  switch (op.op) {
    case 'tap':
      await node.tap(opts);
      return;
    case 'input':
      await node.input(textOf(op), opts);
      return;
    case 'clear':
      await node.clear();
      return;
    case 'key': {
      const phase = op.extra['phase'];
      await node.key(
        keyOf(op),
        phase === 'keydown' || phase === 'keyup' ? phase : undefined
      );
      return;
    }
    case 'scroll':
      await node.scroll(directionOf(op));
      return;
    case 'tapAt':
      await node.tapAt(
        { xRatio: num(op, 'xRatio'), yRatio: num(op, 'yRatio') },
        gestureOf(op)
      );
      return;
    case 'drag':
      await node.drag(
        { xRatio: num(op, 'fromX'), yRatio: num(op, 'fromY') },
        { xRatio: num(op, 'toX'), yRatio: num(op, 'toY') },
        gestureOf(op)
      );
      return;
    default:
      return;
  }
}

export async function performUiOp(driver: Driver, op: UiOp): Promise<void> {
  const timeoutMs = op.extra['timeoutMs'];
  const opts = typeof timeoutMs === 'number' ? { timeoutMs } : undefined;
  if (op.op === 'key' && op.path.length === 0) {
    await driver.key(keyOf(op));
    return;
  }
  const node = nodeAtPath(driver, op.path);
  if (node === null) return;
  await runNodeOp(node, op, opts);
}
