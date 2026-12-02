import { Button } from '@pkgs/ui-root-client-ts/button';
import { FileDropZone } from '@pkgs/ui-root-client-ts/file-drop-zone';
import { PlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

export type DropZoneExampleProps = {
  accept?: readonly string[] | undefined;
  disabled?: boolean | undefined;
};

export function DropZoneExample(props: DropZoneExampleProps): JSX.Element {
  const [names, setNames] = createSignal<readonly string[]>([]);
  const [left, setLeft] = createSignal<readonly string[]>([]);
  return (
    <FileDropZone
      label="Add files"
      dragLabel="Drop to add your files"
      rejectLabel="These files cannot be added"
      accept={props.accept}
      disabled={props.disabled}
      onSelect={(files) =>
        setNames((had) => [...had, ...files.map((f) => f.name)])
      }
      onReject={(files) => setLeft(files.map((file) => file.name))}
      testId="drop-example-input"
      dataSet={{ testid: 'drop-example' }}
    >
      {(open) => (
        <StackVertical gap="sm" align="start">
          <Button
            title="Add files"
            icon={PlusIcon}
            variant="outline"
            size="sm"
            disabled={props.disabled}
            onClick={open}
          />
          <P variant="caption" tone="secondary">
            {'Drop files here, or choose them.'}
          </P>
          <For each={names()}>{(name) => <P variant="caption">{name}</P>}</For>
          <For each={left()}>
            {(name) => (
              <P
                variant="caption"
                tone="secondary"
              >{`${name} was not added`}</P>
            )}
          </For>
        </StackVertical>
      )}
    </FileDropZone>
  );
}

export default function FileDropZoneExample(): JSX.Element {
  return (
    <ExampleRoot>
      <ExampleSection title="Takes any file, dropped or chosen">
        <DropZoneExample />
      </ExampleSection>
      <ExampleSection title="Takes only pictures">
        <DropZoneExample accept={['image/*']} />
      </ExampleSection>
      <ExampleSection title="Disabled while busy">
        <DropZoneExample disabled />
      </ExampleSection>
    </ExampleRoot>
  );
}
