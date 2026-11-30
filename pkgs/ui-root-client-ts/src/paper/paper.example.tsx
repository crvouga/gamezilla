/** @jsxImportSource @solidjs/web */

import { AppBar } from '@pkgs/ui-root-client-ts/app-bar';
import { AppLogo } from '@pkgs/ui-root-client-ts/app-logo';
import { BottomTabBar } from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  BellIcon,
  CircleStopIcon,
  LayoutGridIcon,
  Minimize2Icon,
  SearchIcon,
  UserIcon,
  UsersIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/live-space-pill';
import { Paper, type PaperAccent } from '@pkgs/ui-root-client-ts/paper';
import { SpaceBar } from '@pkgs/ui-root-client-ts/space-bar';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

const noop = (): void => undefined;

const NAV = [
  { id: 'spaces', label: 'Spaces', icon: LayoutGridIcon, active: true },
  { id: 'search', label: 'Search', icon: SearchIcon, active: false },
  { id: 'inbox', label: 'Notifications', icon: BellIcon, active: false },
  { id: 'profile', label: 'Profile', icon: UserIcon, active: false },
].map((item) => ({ ...item, onClick: noop }));

const ACCENTS: readonly PaperAccent[] = [
  'primary',
  'amber',
  'coral',
  'mint',
  'sky',
];

/** Paper itself: a bar, a sheet, each accent with tape, and its keys. */
function MaterialSections(): JSX.Element {
  return (
    <>
      <ExampleSection title="Paper: a bar and a sheet, ink on cream under a fine grain">
        <StackVertical gap="lg">
          <Paper shape="bar">
            <P variant="bodyBold">{'A paper bar'}</P>
            <P variant="caption">{'Ink and its muted stop'}</P>
          </Paper>
          <Paper shape="sheet">
            <P variant="bodyBold">{'A paper sheet'}</P>
            <P>
              {
                'Text on paper prints in ink; links and focus in the deep brand stop.'
              }
            </P>
          </Paper>
        </StackVertical>
      </ExampleSection>
      <ExampleSection title="A space's paper: its accent and a strip of tape">
        <StackVertical gap="lg">
          <For each={ACCENTS}>
            {(accent) => (
              <Paper shape="bar" accent={accent} tape>
                <P variant="bodyBold">{`Accent: ${accent}`}</P>
              </Paper>
            )}
          </For>
        </StackVertical>
      </ExampleSection>
      <ExampleSection title="Paper keys: neutral and destructive, enabled and disabled">
        <Paper shape="bar">
          <StackHorizontal gap="sm" align="center" wrap>
            <Button
              title="People"
              icon={UsersIcon}
              intent="neutral"
              variant="paper"
            />
            <Button
              title="Minimize"
              icon={Minimize2Icon}
              intent="neutral"
              variant="paper"
            />
            <Button
              title="End"
              icon={CircleStopIcon}
              intent="danger"
              variant="paper"
            />
            <Button
              title="People"
              icon={UsersIcon}
              intent="neutral"
              variant="paper"
              disabled
            />
            <Button
              title="End"
              icon={CircleStopIcon}
              intent="danger"
              variant="paper"
              disabled
            />
          </StackHorizontal>
        </Paper>
      </ExampleSection>
    </>
  );
}

/** The shell drawn from paper: the three states, the pill and the tab bar. */
function ShellSections(): JSX.Element {
  return (
    <>
      <ExampleSection title="State A: the app bar">
        <AppBar
          leading={<AppLogo name="Gamezilla" size={32} />}
          items={NAV}
          trailing={<P variant="bodyBold">{'CV'}</P>}
        />
      </ExampleSection>
      <ExampleSection title="State B: an open space's bar replaces it">
        <SpaceBar
          spaceName="crvouga's space"
          title="Chess"
          onBack={noop}
          onMembers={noop}
          onSettings={noop}
          onEnd={noop}
          onMinimize={noop}
        />
      </ExampleSection>
      <ExampleSection title="State C: the app bar with a minimized space's live pill">
        <AppBar
          leading={<AppLogo name="Gamezilla" size={32} />}
          items={NAV}
          live={
            <LiveSpacePill
              title="Chess"
              detail="your turn"
              label="Return to Chess, your turn"
              onOpen={noop}
            />
          }
          trailing={<P variant="bodyBold">{'CV'}</P>}
        />
      </ExampleSection>
      <ExampleSection title="The live pill: live and reconnecting">
        <StackHorizontal gap="md" align="center" wrap>
          <LiveSpacePill
            title="Chess"
            detail="your turn"
            label="Return to Chess, your turn"
            onOpen={noop}
          />
          <LiveSpacePill
            title="Battleship"
            detail="reconnecting"
            status="reconnecting"
            label="Return to Battleship, reconnecting"
            onOpen={noop}
          />
          <LiveSpacePill
            title="2 live spaces"
            label="Show your 2 live spaces"
            onOpen={noop}
          />
        </StackHorizontal>
      </ExampleSection>
      <ExampleSection title="Phone: the tab bar on paper, the pill docked above it">
        <BottomTabBar
          aria-label="Navigation"
          dock={
            <LiveSpacePill
              title="Chess"
              detail="your turn"
              label="Return to Chess, your turn"
              placement="dock"
              onOpen={noop}
            />
          }
          items={NAV.map((item) => ({
            id: item.id,
            label: item.label,
            icon: item.icon,
            current: item.active,
            onPress: noop,
            badge: item.id === 'inbox' ? '3' : undefined,
          }))}
        />
      </ExampleSection>
    </>
  );
}

/** Every paper surface the shell draws, in every state it can be in. */
export default function PaperExample(): JSX.Element {
  return (
    <ExampleRoot gap="xl">
      <MaterialSections />
      <ShellSections />
    </ExampleRoot>
  );
}
