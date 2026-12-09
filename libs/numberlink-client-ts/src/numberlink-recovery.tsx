import type {
  NumberlinkDefinition,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ConfirmationModal } from '@pkgs/ui-root-client-ts/confirmation-modal';
import { Select } from '@pkgs/ui-root-client-ts/select';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { confirmRemovalPreference } from './numberlink-preferences';

/** One stable recovery control, regardless of how many paths are drawn. */
export function NumberlinkRecovery(props: {
  definition: NumberlinkDefinition;
  state: NumberlinkState;
  disabled?: boolean | undefined;
  onAction: (action: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  const confirmRemoval = confirmRemovalPreference.use();
  const [asked, setAsked] = createSignal<string | null>(null);
  const options = () =>
    props.definition.pairs
      .filter((pair) =>
        props.state.paths.some((path) => path.pairId === pair.id)
      )
      .map((pair) => ({ value: pair.id, label: t`Remove path ${pair.label}` }));
  const remove = (pairId: string): void => {
    props.onAction(JSON.stringify({ pairId, cells: [] }));
  };
  const askedLabel = () =>
    props.definition.pairs.find((pair) => pair.id === asked())?.label ?? '';
  return (
    <>
      <Select
        aria-label={t`Remove a path`}
        placeholder={t`Remove a path`}
        surfaceTitle={t`Choose a path to remove`}
        value=""
        options={options()}
        disabled={props.disabled === true || options().length === 0}
        triggerDataSet={{ testid: 'numberlink-remove-path' }}
        onValueChange={(pairId) => {
          if (confirmRemoval()) setAsked(pairId);
          else remove(pairId);
        }}
      />
      <ConfirmationModal
        visible={asked() !== null}
        title={t`Remove path ${askedLabel()}?`}
        message={t`The whole path is erased from the board.`}
        confirmLabel={t`Remove`}
        variant="destructive"
        confirmDataSet={{ testid: 'numberlink-remove-path-confirm' }}
        cancelDataSet={{ testid: 'numberlink-remove-path-cancel' }}
        onConfirm={() => {
          const pairId = asked();
          setAsked(null);
          if (pairId !== null) remove(pairId);
        }}
        onCancel={() => setAsked(null)}
      />
    </>
  );
}
