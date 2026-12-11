import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { List } from '@pkgs/ui-root-client-ts/list';
import { Popover, type PopoverProps } from '@pkgs/ui-root-client-ts/popover';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';
import { ActiveSpaceSheetRow } from './active-space-sheet-row';
import type { RequestLeaveSpaceOptions } from './leave-space-modal-provider';
import type { RequestStopSpaceOptions } from './stop-space-modal-provider';

export type ActiveSpacesDropdownProps = {
  spaceIds: readonly string[];
  trigger: PopoverProps['trigger'];
  placement: PopoverProps['placement'];
  requestStopSpace: (
    spaceId: string,
    options?: RequestStopSpaceOptions
  ) => void;
  requestLeaveSpace: (
    spaceId: string,
    options?: RequestLeaveSpaceOptions
  ) => void;
};

/**
 * The popover behind the miniplayer's "N live spaces" pill,
 * presentational: one row per live space; `rows` is told how to close it.
 */
export function ActiveSpacesDropdownView(props: {
  readonly trigger: PopoverProps['trigger'];
  readonly placement: PopoverProps['placement'];
  readonly rows: (close: () => void) => JSX.Element;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  const { t } = useLingui();
  return (
    <Popover
      label={t`Your live spaces`}
      size="lg"
      trigger={props.trigger}
      placement={props.placement}
      open={open()}
      onOpenChange={setOpen}
    >
      <ScrollView maxHeight="lg">
        <List>{props.rows(() => setOpen(false))}</List>
      </ScrollView>
    </Popover>
  );
}

export function ActiveSpacesDropdown(
  props: ActiveSpacesDropdownProps
): JSX.Element {
  return (
    <ActiveSpacesDropdownView
      trigger={props.trigger}
      placement={props.placement}
      rows={(close) => (
        <For each={props.spaceIds}>
          {(spaceId) => (
            <ActiveSpaceSheetRow
              spaceId={spaceId}
              onOpen={close}
              requestStopSpace={props.requestStopSpace}
              requestLeaveSpace={props.requestLeaveSpace}
            />
          )}
        </For>
      )}
    />
  );
}
