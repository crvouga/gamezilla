import {
  type ComponentDataSet,
  dataAttrs,
} from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, onSettled } from 'solid-js';

export type ScreenMirrorDevice = 'phone' | 'desktop';

export type ScreenMirrorProps = {
  /** Accessible name: whose screen this is. */
  title: string;
  /**
   * The other screen's body markup, already sanitized: no scripts, no
   * values a person typed. It is drawn with this app's own stylesheets and
   * nothing in it can run.
   */
  html: string;
  /** The size the other screen is drawn at before it is scaled to fit. */
  device?: ScreenMirrorDevice | undefined;
  /** DOM `data-*` identifiers; `testid` names the mirrored document. */
  dataSet?: ComponentDataSet | undefined;
};

const BORDER_PX = 1;

const DEVICE_SIZE: Record<ScreenMirrorDevice, { w: number; h: number }> = {
  phone: { w: 390, h: 844 },
  desktop: { w: 1280, h: 800 },
};

function hostStyles(): string {
  if (typeof document === 'undefined') return '';
  return [...document.querySelectorAll('link[rel="stylesheet"], style')]
    .map((node) => node.outerHTML)
    .join('');
}

function mirroredDocument(styles: string, html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8">${styles}<style>html{visibility:hidden}html,body{height:100%;margin:0;pointer-events:none;overflow:hidden}body{display:flex;flex-direction:column}</style></head>${html}</html>`;
}

function showWhenSet(frame: HTMLIFrameElement): void {
  const picture = frame.contentDocument;
  if (picture === null) return;
  void picture.fonts.ready.then(() => {
    picture.documentElement.style.visibility = 'visible';
  });
}

/**
 * `ScreenMirror` -- another person's screen, drawn as they see it and scaled
 * to fit the room it is given, never wider than the device it mirrors. The picture is a sandboxed document with no
 * scripts, forms or navigation: it can be looked at, never used. Its
 * markup must already be sanitized; the mirror adds only this app's styles.
 *
 * @example
 * ```tsx
 * <ScreenMirror title={t`Bob's screen`} html={frame.html} />
 * ```
 */
export function ScreenMirror(props: ScreenMirrorProps): JSX.Element {
  const [styles, setStyles] = createSignal('');
  const [width, setWidth] = createSignal<number | null>(null);
  let host: HTMLDivElement | undefined;
  const size = () => DEVICE_SIZE[props.device ?? 'phone'];
  const scale = createMemo(() => {
    const room = width();
    return room === null || room <= 0 ? 1 : Math.min(1, room / size().w);
  });
  onSettled(() => {
    setStyles(hostStyles());
    if (host === undefined || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver((entries) => {
      setWidth(entries[0]?.contentRect.width ?? null);
    });
    observer.observe(host);
    return () => observer.disconnect();
  });
  return (
    <div
      class="box w-full overflow-hidden rounded-card border border-border bg-surface"
      style={{ 'max-width': `${size().w + BORDER_PX * 2}px` }}
      {...dataAttrs({ component: 'ScreenMirror' })}
    >
      <div
        ref={host}
        class="box w-full overflow-hidden"
        style={{ 'aspect-ratio': `${size().w} / ${size().h}` }}
      >
        <iframe
          class="box border-0"
          title={props.title}
          sandbox="allow-same-origin"
          onLoad={(event) => showWhenSet(event.currentTarget)}
          srcdoc={mirroredDocument(styles(), props.html)}
          style={{
            width: `${size().w}px`,
            height: `${size().h}px`,
            transform: `scale(${scale()})`,
            'transform-origin': 'top left',
          }}
          {...dataAttrs(props.dataSet)}
        />
      </div>
    </div>
  );
}
