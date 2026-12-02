import type { PointerButton } from '@pkgs/ui-testing-root-shared-ts/driver';
import { UiTestError } from '@pkgs/ui-testing-root-shared-ts/ui-test-error';
import type { BunWebView } from './bun-webview-host';

function pointerCounterScript(selector: string | undefined): string {
  return `(function () {
  if (window.__uiTestingPointerCounts === undefined) {
    var counts = { down: 0, up: 0, mouse: 0, click: 0, selector: null, matchesTarget: false, hit: '' };
    window.__uiTestingPointerCounts = counts;
    document.addEventListener('pointerdown', function (e) {
      if (e.isTrusted) counts.down += 1;
    }, true);
    document.addEventListener('mousedown', function (e) {
      if (e.isTrusted) counts.mouse += 1;
    }, true);
    document.addEventListener('pointerup', function (e) {
      if (e.isTrusted) counts.up += 1;
    }, true);
    document.addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      counts.click += 1;
      var elements = e.composedPath().filter(function (node) { return node instanceof Element; });
      counts.matchesTarget = counts.selector === null || elements.some(function (node) { return node.matches(counts.selector); });
      counts.hit = elements.slice(0, 4).map(function (node) { return node.tagName + '[data-testid=' + (node.getAttribute('data-testid') || '').slice(0, 120) + ']'; }).join(' < ');
      var tracking = window.__uiTestingPressVisibility;
      if (counts.matchesTarget && tracking?.selector === counts.selector) tracking.stop();
    }, true);
  }
  var counts = window.__uiTestingPointerCounts;
  counts.selector = ${JSON.stringify(selector ?? null)};
  return [counts.down, counts.up, counts.click, performance.timeOrigin,
    counts.matchesTarget, counts.hit, counts.mouse];
})()`;
}

const RESEND_PAUSE =
  'new Promise(function (resolve) { setTimeout(resolve, 50); })';

const NATIVE_CLICK_ATTEMPTS = 200;

const QUEUED_PRESS_POLLS = 20;

type PointerCounts = {
  readonly down: number;
  readonly up: number;
  readonly mouse: number;
  readonly click: number;
  readonly documentId: number;
  readonly matchesTarget: boolean;
  readonly hit: string;
};

async function readPointerCounts(
  view: BunWebView,
  selector?: string
): Promise<PointerCounts> {
  const raw = await view.evaluate(pointerCounterScript(selector));
  if (
    !Array.isArray(raw) ||
    typeof raw[0] !== 'number' ||
    typeof raw[1] !== 'number'
  ) {
    throw new UiTestError('Bun.WebView: pointer counter returned no counts');
  }
  return {
    down: raw[0],
    up: raw[1],
    mouse: typeof raw[6] === 'number' ? raw[6] : 0,
    click: typeof raw[2] === 'number' ? raw[2] : 0,
    documentId: typeof raw[3] === 'number' ? raw[3] : 0,
    matchesTarget: raw[4] === true,
    hit: typeof raw[5] === 'string' ? raw[5] : 'unknown',
  };
}

function clickProgress(
  completion: 'pointer' | 'click',
  counts: PointerCounts,
  initial: PointerCounts
): 'delivered' | 'pending' | 'send' {
  if (completion !== 'click') return 'send';
  if (counts.documentId !== initial.documentId) return 'delivered';
  if (counts.click > initial.click) {
    if (!counts.matchesTarget)
      throw new UiTestError(
        `Bun.WebView: trusted click missed the selected control; hit ${counts.hit}`
      );
    return 'delivered';
  }
  return counts.down > initial.down && counts.up > initial.up
    ? 'pending'
    : 'send';
}

function pressArrived(counts: PointerCounts, sent: PointerCounts): boolean {
  return (
    counts.down > sent.down ||
    counts.up > sent.up ||
    counts.mouse > sent.mouse ||
    counts.click > sent.click
  );
}

type PressState = {
  initial: PointerCounts | null;
  sent: PointerCounts | null;
  unseenPolls: number;
  pressed: boolean;
};

function pointerPressFinished(
  state: PressState,
  counts: PointerCounts,
  sent: PointerCounts,
  awaitsRelease: boolean
): boolean {
  state.pressed ||= counts.down > sent.down;
  return state.pressed && (!awaitsRelease || counts.up > sent.up);
}

function queuedPressStep(
  state: PressState,
  counts: PointerCounts,
  sent: PointerCounts
): 'wait' | 'send' {
  if (pressArrived(counts, sent)) return 'send';
  return ++state.unseenPolls < QUEUED_PRESS_POLLS ? 'wait' : 'send';
}

function pressStep(
  state: PressState,
  counts: PointerCounts,
  completion: 'pointer' | 'click',
  awaitsRelease: boolean
): 'done' | 'wait' | 'send' {
  state.initial ??= counts;
  const sent = state.sent;
  if (sent !== null && counts.documentId !== sent.documentId) return 'done';
  const progress = clickProgress(completion, counts, state.initial);
  if (progress === 'delivered') return 'done';
  if (progress === 'pending') return 'wait';
  if (sent === null) return 'send';
  if (
    completion === 'pointer' &&
    pointerPressFinished(state, counts, sent, awaitsRelease)
  )
    return 'done';
  return queuedPressStep(state, counts, sent);
}

function sendNativeClick(
  view: BunWebView,
  target: string | { readonly x: number; readonly y: number },
  button: PointerButton
): Promise<void> {
  if (typeof target === 'string') return view.click(target);
  return view.click(target.x, target.y, {
    button: button === 'secondary' ? 'right' : 'left',
  });
}

export async function nativeClick(
  view: BunWebView,
  target: string | { readonly x: number; readonly y: number },
  button: PointerButton = 'primary',
  completion: 'pointer' | 'click' = 'pointer'
): Promise<void> {
  const awaitsRelease = button !== 'secondary';
  const state: PressState = {
    initial: null,
    sent: null,
    unseenPolls: 0,
    pressed: false,
  };
  const selector = typeof target === 'string' ? target : undefined;
  for (let attempt = 1; attempt <= NATIVE_CLICK_ATTEMPTS; attempt += 1) {
    if (attempt > 1) await view.evaluate(RESEND_PAUSE);
    const before = await readPointerCounts(view, selector);
    const step = pressStep(state, before, completion, awaitsRelease);
    if (step === 'done') return;
    if (step === 'wait') continue;
    state.sent = before;
    state.unseenPolls = 0;
    await sendNativeClick(view, target, button);
    const after = await readPointerCounts(view, selector);
    if (pressStep(state, after, completion, awaitsRelease) === 'done') return;
  }
  throw new UiTestError(
    `Bun.WebView: native click at ${JSON.stringify(target)} never delivered a whole press after ${NATIVE_CLICK_ATTEMPTS} attempts`
  );
}
