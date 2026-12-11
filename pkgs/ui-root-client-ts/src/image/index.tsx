import { componentId } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { type CornerShape, shapeClass, spaced } from '../layout-classes';

export type ImageRatio = 'square' | '4:3' | '16:9';

export type ImageFit = 'cover' | 'contain';

export type ImageSize = 'sm' | 'md' | 'lg' | 'full';

export type ImageLoadState = 'loading' | 'loaded' | 'error';

export type ImageProps = {
  src: string;
  /** What the picture shows. `""` marks it decorative. */
  alt: string;
  /** The frame's shape, held while the file loads and if it fails. */
  ratio: ImageRatio;
  /** Default `cover`. */
  fit?: ImageFit | undefined;
  shape?: CornerShape | undefined;
  /** Default `full`. */
  size?: ImageSize | undefined;
  /** Default `lazy`. */
  loading?: 'lazy' | 'eager' | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
};

const RATIO: Readonly<Record<ImageRatio, string>> = {
  square: 'aspect-square',
  '4:3': 'aspect-4/3',
  '16:9': 'aspect-16/9',
};

const FIT: Readonly<Record<ImageFit, string>> = {
  cover: 'object-cover',
  contain: 'object-contain',
};

const SIZE: Readonly<Record<ImageSize, string>> = {
  sm: 'w-16',
  md: 'w-32',
  lg: 'w-64',
  full: 'w-full',
};

function frameClass(image: ImageProps): string {
  return spaced([
    'box overflow-hidden bg-surface-muted',
    SIZE[image.size ?? 'full'],
    RATIO[image.ratio],
    shapeClass(image.shape),
  ]);
}

function pictureClass(image: ImageProps, state: ImageLoadState): string {
  return spaced([
    'block absolute inset-0 w-full h-full transition-opacity motion-reduce:transition-none',
    FIT[image.fit ?? 'cover'],
    state === 'loaded' ? 'opacity-100' : 'opacity-0',
  ]);
}

/**
 * `Image` -- a picture in a fixed frame. The frame (`ratio`, `size`,
 * `radius`) is laid out before the file arrives, so loading never shifts the
 * page: a muted surface fills it while the image loads and stays if the file
 * fails. Loading is lazy unless `loading="eager"` (an image above the fold).
 *
 * `alt` is required. Describe what the picture shows; pass `alt=""` only for
 * a decorative picture next to text that already says it.
 *
 * @example
 * ```tsx
 * <Image src={cover()} alt={t`Board after move 32`} ratio="4:3" shape="card" />
 * <Image src={photo()} alt={name()} ratio="square" size="sm" shape="round" />
 * ```
 */
export function Image(props: ImageProps): JSX.Element {
  const [state, setState] = createSignal(
    (): ImageLoadState => {
      void props.src;
      return 'loading';
    },
    { ownedWrite: true }
  );
  return (
    <div
      class={frameClass(props)}
      data-testid={props.testId}
      data-component={componentId('Image')}
      data-state={state()}
    >
      <img
        class={pictureClass(props, state())}
        src={props.src}
        alt={props.alt}
        width="100%"
        height="100%"
        loading={props.loading ?? 'lazy'}
        decoding="async"
        onLoad={() => setState('loaded')}
        onError={() => setState('error')}
      />
    </div>
  );
}
