import { spaced } from '@pkgs/ui-root-client-ts/layout-classes';
import { spacingClass } from '@pkgs/ui-root-client-ts/space-classes';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { SpaceToken } from '@pkgs/ui-root-shared-ts/token-names';
import type { JSX } from '@solidjs/web';

export type ExampleRootMinHeight = 'sm' | 'md' | 'lg' | 'xl';

export type ExampleRootProps = {
  children: JSX.Element;
  gap?: SpaceToken | undefined;
  grow?: boolean | undefined;
  minHeight?: ExampleRootMinHeight | undefined;
  bounded?: boolean | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const MIN_HEIGHT: Readonly<Record<ExampleRootMinHeight, string>> = {
  sm: 'min-h-50',
  md: 'min-h-90',
  lg: 'min-h-100',
  xl: 'min-h-160',
};

export function ExampleRoot(props: ExampleRootProps): JSX.Element {
  return (
    <div
      class={spaced([
        'box',
        spacingClass({ gap: props.gap ?? 'lg' }),
        props.grow === true ? 'flex-1' : undefined,
        props.minHeight === undefined ? undefined : MIN_HEIGHT[props.minHeight],
        props.bounded === true
          ? 'h-160 min-h-0 overflow-hidden rounded-card border border-border'
          : undefined,
      ])}
      {...dataAttrs({ component: 'ExampleRoot', ...props.dataSet })}
    >
      {props.children}
    </div>
  );
}
