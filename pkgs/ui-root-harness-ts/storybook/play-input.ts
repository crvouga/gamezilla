// @io-wall-ok timers dynamic
import { userEvent as simulated } from 'storybook/test';
import {
  PLAY_INPUT_BINDING,
  type PlayInput,
  playKeys,
} from './play-input-protocol';

type Bridge = (input: PlayInput) => Promise<void>;

function isBridge(value: unknown): value is Bridge {
  return typeof value === 'function';
}

function bridge(): Bridge | undefined {
  const found: unknown = Reflect.get(window, PLAY_INPUT_BINDING);
  return isBridge(found) ? found : undefined;
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function centre(element: Element): { x: number; y: number } {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function takesClicksAt(element: Element, x: number, y: number): boolean {
  const hit = element.ownerDocument.elementFromPoint(x, y);
  return hit !== null && element.contains(hit);
}

function clickPoint(element: Element): { x: number; y: number } | undefined {
  const seen = centre(element);
  if (takesClicksAt(element, seen.x, seen.y)) return seen;
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const scrolled = centre(element);
  return takesClicksAt(element, scrolled.x, scrolled.y) ? scrolled : undefined;
}

async function sendKeys(send: Bridge, text: string): Promise<void> {
  await send({ kind: 'keys', keys: playKeys(text) });
  await nextTask();
}

async function sendPress(
  times: 1 | 2,
  simulate: typeof simulated.click,
  ...args: Parameters<typeof simulated.click>
): Promise<void> {
  const [element, options] = args;
  const send = bridge();
  const point = send === undefined ? undefined : clickPoint(element);
  if (send === undefined || point === undefined || options !== undefined) {
    await simulate(...args);
    return;
  }
  await send({ kind: 'click', ...point, times });
  await nextTask();
}

function playClick(...args: Parameters<typeof simulated.click>): Promise<void> {
  return sendPress(1, simulated.click, ...args);
}

function playDblClick(
  ...args: Parameters<typeof simulated.dblClick>
): Promise<void> {
  return sendPress(2, simulated.dblClick, ...args);
}

async function playKeyboard(
  ...args: Parameters<typeof simulated.keyboard>
): Promise<void> {
  const [text, options] = args;
  const send = bridge();
  if (send === undefined || options !== undefined) {
    await simulated.keyboard(...args);
    return;
  }
  await sendKeys(send, text);
}

async function playType(
  ...args: Parameters<typeof simulated.type>
): Promise<void> {
  const [element, text, options] = args;
  const send = bridge();
  if (send === undefined || options !== undefined) {
    await simulated.type(...args);
    return;
  }
  await playClick(element);
  if (element.ownerDocument.activeElement !== element) {
    await simulated.type(...args);
    return;
  }
  await sendKeys(send, `{End}${text}`);
}

async function playTab(
  ...args: Parameters<typeof simulated.tab>
): Promise<void> {
  const send = bridge();
  if (send === undefined) {
    await simulated.tab(...args);
    return;
  }
  await sendKeys(send, args[0]?.shift ? '{Shift>}{Tab}{/Shift}' : '{Tab}');
}

export const userEvent = {
  ...simulated,
  click: playClick,
  dblClick: playDblClick,
  keyboard: playKeyboard,
  type: playType,
  tab: playTab,
};
