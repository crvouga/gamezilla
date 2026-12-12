// @io-wall-ok timers
import { userEvent as simulated } from 'storybook/test';
import { type PlayInput, playKeys } from './play-input-protocol';

type Bridge = (input: PlayInput) => Promise<void>;

declare global {
  var __playInput__: Bridge | undefined;
}

function bridge(): Bridge | undefined {
  return globalThis.__playInput__;
}

function centre(element: Element): { x: number; y: number } {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function takesClicksAt(element: Element, x: number, y: number): boolean {
  const hit = element.ownerDocument.elementFromPoint(x, y);
  return hit !== null && element.contains(hit);
}

const STEADY_FRAMES = 2;
const STEADY_LIMIT = 30;

function nextFrame(): Promise<unknown> {
  return new Promise((done) => requestAnimationFrame(done));
}

async function steady(element: Element): Promise<void> {
  let still = 0;
  let last = centre(element);
  for (let frame = 0; frame < STEADY_LIMIT && still < STEADY_FRAMES; frame++) {
    await nextFrame();
    const now = centre(element);
    still = now.x === last.x && now.y === last.y ? still + 1 : 0;
    last = now;
  }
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
}

async function press(
  times: 1 | 2,
  simulate: typeof simulated.click,
  ...args: Parameters<typeof simulated.click>
): Promise<void> {
  const [element, options] = args;
  const send = bridge();
  if (send !== undefined) await steady(element);
  const point = send === undefined ? undefined : clickPoint(element);
  if (send === undefined || point === undefined || options !== undefined) {
    await simulate(...args);
    return;
  }
  await send({ kind: 'click', ...point, times });
}

function realClick(...args: Parameters<typeof simulated.click>): Promise<void> {
  return press(1, simulated.click, ...args);
}

function realDblClick(
  ...args: Parameters<typeof simulated.dblClick>
): Promise<void> {
  return press(2, simulated.dblClick, ...args);
}

async function realKeyboard(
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

async function realType(
  ...args: Parameters<typeof simulated.type>
): Promise<void> {
  const [element, text, options] = args;
  const send = bridge();
  if (send === undefined || options !== undefined) {
    await simulated.type(...args);
    return;
  }
  await realClick(element);
  if (element.ownerDocument.activeElement !== element) {
    await simulated.type(...args);
    return;
  }
  await sendKeys(send, `{End}${text}`);
}

async function realTab(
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
  click: realClick,
  dblClick: realDblClick,
  keyboard: realKeyboard,
  type: realType,
  tab: realTab,
};
