import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Combobox } from '@pkgs/ui-root-client-ts/combobox';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { ComboboxOption } from '@pkgs/ui-root-shared-ts/combobox-types';
import type { JSX } from '@solidjs/web';
import { children, createMemo, Match, Show, Switch } from 'solid-js';
import type { SpacePerson } from './space-person-view';
import { SpacePersonAvatar } from './space-person-view';

export type SpaceAddCandidate = SpacePerson & {
  readonly searchText: string;
};

export type SpaceAddOutcome =
  | { readonly kind: 'added'; readonly name: string }
  | { readonly kind: 'failed'; readonly name: string; readonly reason: string };

export type SpaceShareAddPeopleViewProps = {
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  /** People to offer, already without those who have access. */
  readonly candidates: readonly SpaceAddCandidate[];
  /** The people search is still answering. */
  readonly searching: boolean;
  /** A person is being added; the search waits for the answer. */
  readonly adding: boolean;
  /** Shown instead of results when the viewer may not search people. */
  readonly searchDenied?: JSX.Element;
  readonly onPick: (person: SpaceAddCandidate) => void;
  /** The last addition's answer, shown under the search. */
  readonly outcome?: SpaceAddOutcome | undefined;
  /** Tries a failed addition again. */
  readonly onRetry: () => void;
};

function AdditionFailed(props: {
  readonly outcome: Extract<SpaceAddOutcome, { kind: 'failed' }>;
  readonly onRetry: () => void;
}): JSX.Element {
  return (
    <StackHorizontal align="center" gap="sm" testId={Handles.spaceAddFailed}>
      <StackVertical grow shrink>
        <P variant="caption" tone="destructive">
          <Trans>Couldn't add {props.outcome.name}.</Trans>{' '}
          {props.outcome.reason}
        </P>
      </StackVertical>
      <Button
        onClick={() => props.onRetry()}
        size="sm"
        intent="neutral"
        variant="outline"
        title={<Trans>Try again</Trans>}
        dataSet={{ testid: Handles.spaceAddRetry }}
      />
    </StackHorizontal>
  );
}

function AdditionStatus(
  props: Pick<SpaceShareAddPeopleViewProps, 'outcome' | 'onRetry'>
): JSX.Element {
  const added = () => {
    const outcome = props.outcome;
    return outcome?.kind === 'added' ? outcome : undefined;
  };
  const failed = () => {
    const outcome = props.outcome;
    return outcome?.kind === 'failed' ? outcome : undefined;
  };
  return (
    <StackVertical role="status">
      <Switch
        fallback={
          <P variant="caption">
            <Trans>
              People you add find this space in Spaces, under Shared with you.
            </Trans>
          </P>
        }
      >
        <Match when={added()}>
          {(outcome) => (
            <P
              variant="caption"
              tone="success"
              dataSet={{ testid: Handles.spaceAddSuccess }}
            >
              <Trans>
                {outcome().name} added. They'll find this space in Spaces, under
                Shared with you.
              </Trans>
            </P>
          )}
        </Match>
        <Match when={failed()}>
          {(outcome) => (
            <AdditionFailed
              outcome={outcome()}
              onRetry={() => props.onRetry()}
            />
          )}
        </Match>
      </Switch>
    </StackVertical>
  );
}

/** The host's people search in the share sheet. */
export function SpaceShareAddPeopleView(
  props: SpaceShareAddPeopleViewProps
): JSX.Element {
  const { t } = useLingui();
  const options = createMemo((): ComboboxOption[] =>
    props.candidates.map((person) => ({
      value: person.id,
      label: person.name,
      searchText: person.searchText,
      dataSet: { testid: Handles.spaceAddPerson(person.id) },
      preview: <SpacePersonAvatar person={person} size="sm" />,
    }))
  );
  const emptyMessage = (): JSX.Element | undefined =>
    props.query.trim().length > 0 && !props.searching ? (
      <Trans>No people found</Trans>
    ) : undefined;
  const onValueChange = (id: string): void => {
    const person = props.candidates.find((candidate) => candidate.id === id);
    if (person !== undefined) props.onPick(person);
  };
  const denied = children(() => props.searchDenied);
  const searchAllowed = (): boolean =>
    !denied.toArray().some((node) => node !== null && node !== undefined);
  return (
    <StackVertical gap="sm">
      <Show when={searchAllowed()} fallback={denied()}>
        <Combobox
          label={t`Add people`}
          surfaceTitle={<Trans>Add people</Trans>}
          options={options()}
          onValueChange={onValueChange}
          query={props.query}
          onQueryChange={(query) => props.onQueryChange(query)}
          filterOption={() => true}
          placeholder={t`Search by username`}
          searchPlaceholder={t`Search by username`}
          loading={props.searching && options().length === 0}
          disabled={props.adding}
          emptyMessage={emptyMessage()}
          triggerDataSet={{ testid: Handles.spaceAddTrigger }}
          searchDataSet={{ testid: Handles.spaceAddQuery }}
        />
        <AdditionStatus
          outcome={props.outcome}
          onRetry={() => props.onRetry()}
        />
      </Show>
    </StackVertical>
  );
}
