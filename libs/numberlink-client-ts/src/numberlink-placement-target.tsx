import type { EndpointPair } from '@libs/numberlink-shared-ts/numberlink-types';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';

/** Say where the chosen endpoint stands; the board marks the same cell. */
export function NumberlinkPlacementTarget(props: {
  pair: EndpointPair;
  endpoint: 0 | 1;
}) {
  const coordinate = () => {
    const cell = props.pair.endpoints[props.endpoint];
    return `${String.fromCharCode(65 + cell.x)}${cell.y + 1}`;
  };
  return (
    <VisuallyHidden role="status" testId="numberlink-placement-target">
      <Trans>
        Pair {props.pair.label} at {coordinate()}. Choose an empty cell to move
        it.
      </Trans>
    </VisuallyHidden>
  );
}
