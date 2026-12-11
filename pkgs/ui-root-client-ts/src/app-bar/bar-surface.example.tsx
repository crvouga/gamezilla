import { AppBar, Bar, LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppLogo } from '@pkgs/ui-root-client-ts/app-logo';
import { BottomTabBar } from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  BellIcon,
  LayoutGridIcon,
  Minimize2Icon,
  PowerIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

const noop = (): void => undefined;

const NAV = [
  { id: 'spaces', label: 'Spaces', icon: LayoutGridIcon, active: true },
  { id: 'search', label: 'Search', icon: SearchIcon, active: false },
  { id: 'inbox', label: 'Notifications', icon: BellIcon, active: false },
  { id: 'profile', label: 'Profile', icon: UserIcon, active: false },
].map((item) => ({ ...item, onClick: noop }));

function BarKeysSection(): JSX.Element {
  return (
    <ExampleSection title="A bar is flat: its keys sit straight on the page">
      <Bar>
        <StackHorizontal gap="sm" align="center" wrap grow>
          <Button
            title="People"
            icon={UsersIcon}
            intent="neutral"
            variant="solid"
          />
          <Button
            title="Minimize"
            icon={Minimize2Icon}
            intent="neutral"
            variant="solid"
          />
          <Button
            title="End"
            icon={PowerIcon}
            intent="danger"
            variant="outline"
          />
          <Button
            title="People"
            icon={UsersIcon}
            intent="neutral"
            variant="solid"
            disabled
          />
          <Button
            title="End"
            icon={PowerIcon}
            intent="danger"
            variant="outline"
            disabled
          />
        </StackHorizontal>
      </Bar>
    </ExampleSection>
  );
}

function AppBarStateSections(): JSX.Element {
  return (
    <>
      <ExampleSection title="State A: the app bar">
        <AppBar
          leading={<AppLogo name="acme" size="lg" />}
          items={NAV}
          trailing={<P variant="bodyBold">{'CV'}</P>}
        />
      </ExampleSection>
      <ExampleSection title="State B: a screen's own bar replaces it">
        <AppBar
          leading={<P variant="bodyBold">{"crvouga's space · Chess"}</P>}
        />
      </ExampleSection>
      <ExampleSection title="State C: the app bar with a minimized space's live pill inside it">
        <AppBar
          leading={<AppLogo name="acme" size="lg" />}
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
    </>
  );
}

function LivePillSection(): JSX.Element {
  return (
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
  );
}

function PhoneTabBarSection(): JSX.Element {
  return (
    <ExampleSection title="Phone: the tab bar, the live pill above it">
      <BottomTabBar
        aria-label="Navigation"
        dock={
          <LiveSpacePill
            title="crvouga’s space with a long name"
            detail="1 here"
            label="Return to crvouga’s space with a long name, 1 here"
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
  );
}

function ShellSections(): JSX.Element {
  return (
    <>
      <AppBarStateSections />
      <LivePillSection />
      <PhoneTabBarSection />
    </>
  );
}

export default function BarSurfaceExample(): JSX.Element {
  return (
    <ExampleRoot gap="xl">
      <BarKeysSection />
      <ShellSections />
    </ExampleRoot>
  );
}
