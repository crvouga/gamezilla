// @io-wall-ok clock timers random
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { Device, LiveTarget } from './live-browser';
import { openDevice } from './live-browser';

export type LiveDevices = {
  host: Device | null;
  guest: Device | null;
  shown: Device | null;
  readonly previousPeers: Device[];
};

export function requireDevice(device: Device | null, who: string): Device {
  if (device === null)
    throw new Error(`no ${who}: a journey opens the app first`);
  return device;
}

export async function openGuestDevice(
  target: LiveTarget,
  devices: LiveDevices,
  link: string,
  open: typeof openDevice = openDevice
): Promise<void> {
  devices.guest ??= await open(target);
  const guest = requireDevice(devices.guest, 'guest');
  await navigateLiveDevice(
    devices,
    guest,
    new URL(link, target.webOrigin).href
  );
}

const DOCUMENT_MARK = '__liveJourneyDocument';
const DOCUMENT_COMMIT_MS = 30_000;
const DOCUMENT_POLL_MS = 50;
const DOCUMENT_POLL_LIMIT =
  Math.ceil(DOCUMENT_COMMIT_MS / DOCUMENT_POLL_MS) + 1;

async function replacedDocument(
  device: Device,
  mark: string
): Promise<boolean> {
  try {
    return (await device.view.evaluate(`globalThis.${DOCUMENT_MARK}`)) !== mark;
  } catch {
    return false;
  }
}

export async function navigateLiveDevice(
  devices: LiveDevices,
  device: Device,
  url?: string
): Promise<void> {
  devices.shown = device;
  await device.view.cdp('Page.bringToFront', {});
  const mark = crypto.randomUUID();
  await device.view
    .evaluate(`globalThis.${DOCUMENT_MARK} = ${JSON.stringify(mark)}`)
    .catch(() => undefined);
  if (url === undefined) await device.driver.launch();
  else await device.view.navigate(url);
  const deadline = Date.now() + DOCUMENT_COMMIT_MS;
  for (let poll = 0; poll < DOCUMENT_POLL_LIMIT; poll++) {
    if (await replacedDocument(device, mark)) return;
    if (Date.now() > deadline) break;
    await Bun.sleep(DOCUMENT_POLL_MS);
  }
  throw new Error('the reopened app never replaced the previous page');
}

const PROBE_INSTALL = `(() => { if (globalThis.__ro) return; globalThis.__ro = []; const t0 = performance.now(); const nm = (e) => e.tagName.toLowerCase() + '[' + (e.dataset.component ?? e.dataset.testid ?? String(e.className).slice(0, 24)) + ']' + (e.parentElement ? '<' + (e.parentElement.dataset.component ?? String(e.parentElement.className).slice(0,16)) : ''); const seen = new WeakSet(); const ro = new ResizeObserver((es) => { for (const x of es) { const b = x.target.getBoundingClientRect(); globalThis.__ro.push(Math.round(performance.now() - t0) + ' ' + nm(x.target) + ' y=' + b.y.toFixed(1) + ' h=' + b.height.toFixed(1) + ' w=' + b.width.toFixed(1)); } }); const scan = () => { for (const e of document.querySelectorAll('[data-game-column] *')) { const d = e.getBoundingClientRect(); if (!seen.has(e) && e.tagName !== 'svg' && !e.closest('svg') && d.width > 60) { seen.add(e); ro.observe(e); } } }; scan(); new MutationObserver(scan).observe(document.body, { childList: true, subtree: true }); })()`;
export async function actOnLiveDevice(
  devices: LiveDevices,
  device: Device,
  gestures: (ui: Driver) => Promise<void>,
  name?: string
): Promise<void> {
  devices.shown = device;
  await device.view.cdp('Page.bringToFront', {});
  await device.view.evaluate(PROBE_INSTALL).catch(() => undefined);
  try {
    await gestures(device.driver);
    const seen = await device.view.evaluate('JSON.stringify(globalThis.__ro?.filter((l) => / y=(1[4-9]\\d|2[0-5]\\d)\\./.test(l)).slice(-80))').catch(() => null);
    console.error('PROBEOK', name, seen);
  } catch (error) {
    const log = await device.view.evaluate('JSON.stringify(globalThis.__ro?.slice(-150))').catch(() => null);
    console.error('PROBE', name, log);
    if (name === undefined) throw error;
    throw new Error(`${name}: ${String(error)}`, { cause: error });
  }
}

export async function runLiveCleanups(
  devices: LiveDevices,
  cleanups: ReadonlyMap<string, (ui: Driver) => Promise<void>>,
  report: (key: string, error: unknown) => void | Promise<void>
): Promise<unknown> {
  const host = devices.host;
  if (host === null) return null;
  let failure: unknown = null;
  for (const [key, cleanup] of cleanups) {
    try {
      await actOnLiveDevice(devices, host, cleanup);
    } catch (error) {
      await report(key, error);
      failure ??= error;
    }
  }
  return failure;
}
