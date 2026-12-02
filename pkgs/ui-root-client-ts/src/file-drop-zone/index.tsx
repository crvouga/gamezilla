import {
  type ComponentDataSet,
  dataAttrs,
} from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createFileInputController, fileInput } from '@ui-sdk/core/file-input';
import { createParts } from '@ui-sdk/solid/primitive';
import { Show } from 'solid-js';
import { useUiCue } from '../theme-context/index';

const DropParts = createParts(fileInput, {
  root: 'div',
  input: 'input',
  dropzone: 'div',
});

const NO_FILES: File[] = [];

export type FileDropZoneProps = {
  /** Accessible name of the file chooser behind the zone. */
  label: string;
  /** What the zone says while files are dragged over it (`Drop to add`). */
  dragLabel: string;
  /** What the zone says while files it will not take are dragged over it. */
  rejectLabel: string;
  /** File types taken (`['image/*', '.pdf']`); every file when left out. */
  accept?: readonly string[] | undefined;
  disabled?: boolean | undefined;
  /** Every file chosen or dropped, in the order the person gave them. */
  onSelect: (files: readonly File[]) => void;
  /** Files the zone did not take because of `accept`. */
  onReject?: ((files: readonly File[]) => void) | undefined;
  /** The zone's content; `open` opens the system file chooser. */
  children: (open: () => void) => JSX.Element;
  /** Rendered as `data-testid` on the file input. */
  testId?: string | undefined;
  dataSet?: ComponentDataSet;
};

function DropOverlay(props: {
  readonly reject: boolean;
  readonly label: string;
}): JSX.Element {
  return (
    <div
      class="box absolute inset-0 z-1 flex items-center justify-center p-4 rounded-control bg-surface-overlay shadow-float pointer-events-none"
      data-slot="drop-overlay"
    >
      <span
        class={[
          'text textLabel text-center',
          props.reject ? 'text-destructive' : 'text-text',
        ]}
      >
        {props.label}
      </span>
    </div>
  );
}

/**
 * `FileDropZone` -- takes files dropped onto its content, and opens the
 * system file chooser for the control inside it that calls `open`. While
 * files are dragged over it the zone is outlined and says where to drop
 * them (`dragLabel`), or that they will not be taken (`rejectLabel`, with
 * `accept`). Both ways of adding files hand the same list to `onSelect`, so a
 * screen validates them once. The native file input stays in the document,
 * out of sight and out of the tab order; keep a visible control that calls
 * `open` for people who cannot drag.
 */
export function FileDropZone(props: FileDropZoneProps): JSX.Element {
  const cue = useUiCue();
  const chooser = createFileInputController();
  return (
    <DropParts.Root
      multiple
      value={NO_FILES}
      controller={chooser}
      {...(props.accept === undefined ? {} : { accept: props.accept })}
      disabled={props.disabled === true}
      onValueChange={(_files, change) => {
        if (change.added.length === 0) return;
        cue('drop-accepted');
        props.onSelect(change.added);
      }}
      onReject={(rejected) => {
        cue('drop-rejected');
        props.onReject?.(rejected.map((r) => r.file));
      }}
      class="contents"
    >
      <DropParts.Input
        hidden
        aria-label={props.label}
        data-testid={props.testId}
      />
      <DropParts.Dropzone
        class={(zone) => [
          'relative min-w-0 rounded-control outline-2 outline-dashed outline-offset-4 outline-transparent',
          {
            'outline-focus-ring': zone.dragAccept,
            'outline-destructive': zone.dragReject,
          },
        ]}
        {...dataAttrs({ component: 'FileDropZone', ...props.dataSet })}
      >
        {(zone) => (
          <>
            {props.children(() => {
              chooser.open();
            })}
            <Show when={zone.dragging}>
              <DropOverlay
                reject={zone.dragReject}
                label={zone.dragReject ? props.rejectLabel : props.dragLabel}
              />
            </Show>
          </>
        )}
      </DropParts.Dropzone>
    </DropParts.Root>
  );
}
