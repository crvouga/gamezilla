import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { H3 } from '@pkgs/ui-root-client-ts/heading';
import type { MutationStep } from '@pkgs/ui-root-client-ts/mutation-step';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Tabs } from '@pkgs/ui-root-client-ts/tabs';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import type { SpaceManagementPage } from './space-management-context';

export type SpaceManagementViewProps = {
  readonly page: SpaceManagementPage;
  readonly onNavigate: (next: SpaceManagementPage) => void;
  readonly onClose: () => void;
  readonly people: JSX.Element;
  readonly sharing: JSX.Element;
  readonly spaceName: string;
  readonly onRename?: (() => void) | undefined;
  readonly removal?: MutationStep | undefined;
};

type ManagementTab = SpaceManagementPage['tab'];

function GeneralSettings(props: {
  readonly spaceName: string;
  readonly onRename?: (() => void) | undefined;
}): JSX.Element {
  return (
    <>
      <H3 size="label">
        <Trans>Space name</Trans>
      </H3>
      <P dataSet={{ testid: Handles.spaceSettingsName }}>{props.spaceName}</P>
      <Show when={props.onRename} keyed>
        {(rename) => (
          <Button
            title={<Trans>Edit name</Trans>}
            onClick={rename}
            dataSet={{ testid: Handles.spaceRename }}
          />
        )}
      </Show>
    </>
  );
}

function ManagementTabBody(props: {
  readonly tab: ManagementTab;
  readonly spaceName: string;
  readonly onRename?: (() => void) | undefined;
  readonly people: JSX.Element;
  readonly sharing: JSX.Element;
}): JSX.Element {
  return (
    <StackVertical paddingY="md" gap="sm">
      <Switch>
        <Match when={props.tab === 'general'}>
          <GeneralSettings
            spaceName={props.spaceName}
            onRename={props.onRename}
          />
        </Match>
        <Match when={props.tab === 'people'}>{props.people}</Match>
        <Match when={props.tab === 'sharing'}>{props.sharing}</Match>
      </Switch>
    </StackVertical>
  );
}

/** Shows a space’s people, sharing and settings, including removal confirmations. */
export function SpaceManagementView(
  props: SpaceManagementViewProps
): JSX.Element {
  const { t } = useLingui();
  const settings = () => props.page.area === 'settings';
  const tabs = (): { value: ManagementTab; label: string }[] => [
    ...(settings() ? [{ value: 'general' as const, label: t`General` }] : []),
    { value: 'people' as const, label: t`People` },
    { value: 'sharing' as const, label: t`Sharing` },
  ];
  const navigateTab = (tab: ManagementTab): void => {
    if (settings()) props.onNavigate({ area: 'settings', tab });
    else if (tab !== 'general') props.onNavigate({ area: 'people', tab });
  };
  return (
    <ResponsiveSurface
      visible
      presentation={props.removal ? 'modal' : 'responsive'}
      title={
        props.removal?.title() ??
        (settings() ? t`Space settings` : t`People in this space`)
      }
      size={settings() ? 'large' : 'medium'}
      height={settings() ? 'stable' : 'content'}
      onClose={() => props.onClose()}
      closeDataSet={{
        testid:
          props.page.tab === 'sharing'
            ? Handles.spaceShareClose
            : Handles.spaceMembersClose,
      }}
    >
      <Show
        when={props.removal}
        keyed
        fallback={
          <Tabs
            aria-label={settings() ? t`Space settings` : t`People and sharing`}
            testId={Handles.spaceManagementTabs}
            items={tabs()}
            value={props.page.tab}
            onValueChange={navigateTab}
          >
            {(tab) => (
              <ManagementTabBody
                tab={tab}
                spaceName={props.spaceName}
                onRename={props.onRename}
                people={props.people}
                sharing={props.sharing}
              />
            )}
          </Tabs>
        }
      >
        {(step) => <step.Body />}
      </Show>
    </ResponsiveSurface>
  );
}
