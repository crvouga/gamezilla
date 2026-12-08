import { componentDataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { type IconProps, iconEdge } from '../create-icon/index';

export function illustration(src: string) {
  return function Illustration(
    props: Pick<IconProps, 'size' | 'dataSet'>
  ): JSX.Element {
    return (
      <img
        {...componentDataAttrs('Illustration', props.dataSet)}
        src={src}
        decoding="sync"
        data-icon-family="artwork"
        alt=""
        aria-hidden="true"
        width={iconEdge(props.size ?? 'xl')}
        height={iconEdge(props.size ?? 'xl')}
        class="shrink-0"
      />
    );
  };
}
