import { ListEndLoader } from '@pkgs/ui-root-client-ts/list-end-loader';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Show } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

const PAGE_SIZE = 8;
const LAST_PAGE = 3;

function rowsOf(pages: number): readonly number[] {
  return Array.from({ length: pages * PAGE_SIZE }, (_, index) => index + 1);
}

function Rows(props: { rows: readonly number[] }): JSX.Element {
  return (
    <For each={props.rows}>
      {(number) => (
        <div class="box p-3 bg-surface rounded-sm">
          <p class="text">{`Pack ${number}`}</p>
        </div>
      )}
    </For>
  );
}

function SectionLabel(props: { label: string }): JSX.Element {
  return <p class="text textSectionLabel">{props.label}</p>;
}

export default function ListEndLoaderExample(): JSX.Element {
  const [pages, setPages] = createSignal(1);
  return (
    <ExampleRoot>
      <p class="text textCaption">
        {
          'A list with more to come ends in one spinner. It asks for the next page before it reaches the screen, and it is gone once the last page is in.'
        }
      </p>
      <SectionLabel label="More to come: a spinner ends the list" />
      <div class="box h-50 border border-solid border-border rounded-sm">
        <ScrollView padding="md" gap="sm">
          <Rows rows={rowsOf(1)} />
          <ListEndLoader
            loadedCount={PAGE_SIZE}
            onReach={() => undefined}
            label="Loading more packs"
            dataSet={{ testid: 'list-end-loader-more' }}
          />
        </ScrollView>
      </div>
      <SectionLabel label="Last page: nothing under the list" />
      <div class="box h-50 border border-solid border-border rounded-sm">
        <ScrollView padding="md" gap="sm">
          <Rows rows={rowsOf(LAST_PAGE)} />
        </ScrollView>
      </div>
      <SectionLabel label="Scroll to the end: pages arrive, then the spinner goes" />
      <div class="box h-50 border border-solid border-border rounded-sm">
        <ScrollView padding="md" gap="sm">
          <Rows rows={rowsOf(pages())} />
          <Show when={pages() < LAST_PAGE}>
            <ListEndLoader
              loadedCount={pages() * PAGE_SIZE}
              onReach={() => setPages((count) => count + 1)}
              label="Loading more packs"
              dataSet={{ testid: 'list-end-loader-paged' }}
            />
          </Show>
        </ScrollView>
      </div>
    </ExampleRoot>
  );
}
