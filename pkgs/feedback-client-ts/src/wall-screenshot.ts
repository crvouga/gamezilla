import type { ScreenBox, ScreenshotFile } from '@pkgs/feedback-shared-ts/types';
import type { ScreenshotOptions, ScreenshotPort } from './ports';

type BrowserWindow = Window & typeof globalThis;

const MAX_WIDTH = 1280;
const QUALITY = 0.8;
const ASSET_TIMEOUT_MS = 750;
const IMAGE_REDRAW_INTERVAL_MS = 16;
const MAX_WEBKIT_REDRAWS = 2;
const CLONE_SLICE_MS = 8;
const MARK_PX = 3;
const EXCLUDED_SELECTOR =
  '[data-feedback-root], [data-feedback-private], noscript, iframe[id^="__SANDBOX__"]';
const CSS_IMAGE_PROPERTIES = [
  'background-image',
  'border-image-source',
  '-webkit-border-image',
  '-webkit-mask-image',
  'list-style-image',
] as const;

const library = () => import('modern-screenshot');

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new Error('Screenshot capture aborted');
}

function escapeCssDataUrls(value: string): string {
  if (!value.includes('data:')) return value;
  let result = '';
  let cursor = 0;
  for (let step = 0; step < value.length && cursor < value.length; step += 1) {
    const start = value.indexOf('url(', cursor);
    if (start === -1) return result + value.slice(cursor);
    const quote = value[start + 4];
    if (
      (quote !== '"' && quote !== "'") ||
      !value.startsWith('data:', start + 5)
    ) {
      result += value.slice(cursor, start + 4);
      cursor = start + 4;
      continue;
    }
    const end = value.indexOf(quote, start + 5);
    if (end === -1) return result + value.slice(cursor);
    const inner = value.slice(start + 5, end);
    const escaped =
      quote === '"'
        ? inner.replaceAll("'", '%27')
        : inner.replaceAll('"', '%22');
    result += value.slice(cursor, start + 5) + escaped + quote;
    cursor = end + 1;
  }
  return result;
}

function normalizeClonedNodeCssUrls(node: Node, view: BrowserWindow): void {
  if (!(node instanceof view.HTMLElement)) return;
  for (const property of CSS_IMAGE_PROPERTIES) {
    const value = node.style.getPropertyValue(property);
    if (!value || !value.includes('data:')) continue;
    const escaped = escapeCssDataUrls(value);
    if (escaped !== value)
      node.style.setProperty(
        property,
        escaped,
        node.style.getPropertyPriority(property)
      );
  }
}

function mark(
  canvas: HTMLCanvasElement,
  view: Window,
  width: number,
  highlight: ScreenBox
): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const scale = canvas.width / width;
  const root = view.getComputedStyle(view.document.documentElement);
  context.strokeStyle =
    root.getPropertyValue('--color-destructive').trim() ||
    view.getComputedStyle(view.document.body).color;
  context.lineWidth = MARK_PX * scale;
  const inset = (MARK_PX / 2) * scale;
  context.strokeRect(
    highlight.x * scale - inset,
    highlight.y * scale - inset,
    highlight.width * scale + inset * 2,
    highlight.height * scale + inset * 2
  );
}

function yieldToMain(view: Window): Promise<void> {
  return new Promise((resolve) => {
    view.setTimeout(resolve, 0);
  });
}

function nextFrame(view: Window, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = (): void => resolve();
    signal?.addEventListener('abort', onAbort, { once: true });
    const onFrame = (): void => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    if (typeof view.requestAnimationFrame === 'function')
      view.requestAnimationFrame(onFrame);
    else view.setTimeout(onFrame, 0);
  });
}

async function afterPaint(view: Window, signal?: AbortSignal): Promise<void> {
  await nextFrame(view, signal);
  await nextFrame(view, signal);
  if (!signal?.aborted) await yieldToMain(view);
}

function createCaptureOptions(
  document: Document,
  view: BrowserWindow,
  signal: AbortSignal | undefined
) {
  const width = view.innerWidth;
  const height = view.innerHeight;
  let sliceStart = view.performance.now();
  return {
    width,
    height,
    timeout: ASSET_TIMEOUT_MS,
    drawImageInterval: IMAGE_REDRAW_INTERVAL_MS,
    scale: Math.min(view.devicePixelRatio || 1, MAX_WIDTH / width),
    backgroundColor: view.getComputedStyle(document.body).backgroundColor,
    style: {
      transform: `translate(${-view.scrollX}px, ${-view.scrollY}px)`,
    },
    features: { copyScrollbar: false },
    autoDestruct: false,
    fetchFn: signal
      ? (): Promise<false> => {
          throwIfAborted(signal);
          return Promise.resolve(false);
        }
      : null,
    filter: (node: Node) =>
      !signal?.aborted &&
      (!(node instanceof view.Element) || !node.matches(EXCLUDED_SELECTOR)),
    onCloneEachNode: async (cloned: Node) => {
      throwIfAborted(signal);
      normalizeClonedNodeCssUrls(cloned, view);
      if (view.performance.now() - sliceStart >= CLONE_SLICE_MS) {
        await yieldToMain(view);
        throwIfAborted(signal);
        sliceStart = view.performance.now();
      }
    },
    onCloneNode: () => {
      throwIfAborted(signal);
    },
    onEmbedNode: () => {
      throwIfAborted(signal);
    },
  };
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  signal?: AbortSignal
): Promise<ScreenshotFile | null> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', QUALITY)
  );
  if (!blob || signal?.aborted) return null;
  return {
    contentType: 'image/jpeg',
    bytes: new Uint8Array(await blob.arrayBuffer()),
  };
}

async function capture(
  document: Document,
  options: ScreenshotOptions | undefined
): Promise<ScreenshotFile | null> {
  const view = document.defaultView;
  const signal = options?.signal;
  if (!view || signal?.aborted) return null;
  const [module] = await Promise.all([library(), afterPaint(view, signal)]);
  if (signal?.aborted) return null;
  const { createContext, destroyContext, domToCanvas } = module;
  const captureOptions = createCaptureOptions(document, view, signal);
  const context = await createContext(document.documentElement, captureOptions);
  context.onCreateForeignObjectSvg = () => {
    throwIfAborted(signal);
    context.drawImageCount = Math.min(
      context.drawImageCount,
      MAX_WEBKIT_REDRAWS
    );
  };
  try {
    throwIfAborted(signal);
    const canvas = await domToCanvas(context);
    throwIfAborted(signal);
    if (options?.highlight)
      mark(canvas, view, captureOptions.width, options.highlight);
    return await encodeCanvas(canvas, signal);
  } finally {
    destroyContext(context);
  }
}

export function browserScreenshotPort(document: Document): ScreenshotPort & {
  prepare(): void;
} {
  return {
    capture: (options) => capture(document, options).catch(() => null),
    prepare: () => void library().catch(() => undefined),
  };
}
