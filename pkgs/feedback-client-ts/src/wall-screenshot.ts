import type { ScreenBox, ScreenshotFile } from '@pkgs/feedback-shared-ts/types';
import type { ScreenshotOptions, ScreenshotPort } from './ports';

const MAX_WIDTH = 1280;
const QUALITY = 0.8;
const ASSET_TIMEOUT_MS = 750;
const IMAGE_REDRAW_INTERVAL_MS = 16;

const library = () => import('modern-screenshot');

const MARK_PX = 3;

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

function afterPaint(view: Window): Promise<void> {
  return new Promise((resolve) => {
    const schedule = () => {
      view.setTimeout(resolve, 0);
    };
    if (typeof view.requestAnimationFrame === 'function')
      view.requestAnimationFrame(schedule);
    else schedule();
  });
}

async function capture(
  document: Document,
  options: ScreenshotOptions | undefined
): Promise<ScreenshotFile | null> {
  const view = document.defaultView;
  if (!view) return null;
  const [module] = await Promise.all([library(), afterPaint(view)]);
  const { domToCanvas } = module;
  const width = view.innerWidth;
  const height = view.innerHeight;
  const canvas = await domToCanvas(document.documentElement, {
    width,
    height,
    timeout: ASSET_TIMEOUT_MS,
    drawImageInterval: IMAGE_REDRAW_INTERVAL_MS,
    scale: Math.min(view.devicePixelRatio || 1, MAX_WIDTH / width),
    backgroundColor: view.getComputedStyle(document.body).backgroundColor,
    style: {
      transform: `translate(${-view.scrollX}px, ${-view.scrollY}px)`,
    },
    filter: (node) =>
      !(node instanceof view.Element) ||
      !node.matches('[data-feedback-root], [data-feedback-private], noscript'),
  });
  if (options?.highlight) mark(canvas, view, width, options.highlight);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', QUALITY)
  );
  if (!blob) return null;
  return {
    contentType: 'image/jpeg',
    bytes: new Uint8Array(await blob.arrayBuffer()),
  };
}

export function browserScreenshotPort(document: Document): ScreenshotPort & {
  prepare(): void;
} {
  return {
    capture: (options) => capture(document, options).catch(() => null),
    prepare: () => void library().catch(() => undefined),
  };
}
