import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { BackIconButton } from '@pkgs/ui-root-client-ts/back-icon-button';
import { CloseIconButton } from '@pkgs/ui-root-client-ts/close-icon-button';
import {
  IconButton,
  iconButtonAvatarContentSize,
} from '@pkgs/ui-root-client-ts/icon-button';
import {
  BellIcon,
  EllipsisIcon,
  SettingsIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { avatarPixels } from '../avatar/index';
import { iconButtonPixels } from '../icon-button/index';

const AVATAR_BUTTON_SIZE = 40;

function Row(props: { label: string; children: JSX.Element }): JSX.Element {
  return (
    <div class="box gap-2">
      <p class="text textFootnote">{props.label}</p>
      <div class="box flex-row flex-wrap gap-2 items-center">
        {props.children}
      </div>
    </div>
  );
}

function HeaderRow(): JSX.Element {
  return (
    <Row label="Header controls: 40px disc, 20px Regular icon">
      <BackIconButton onClick={() => undefined} />
      <IconButton label="Notifications" onClick={() => undefined}>
        <BellIcon size="md" tone="default" />
      </IconButton>
      <IconButton label="More" onClick={() => undefined}>
        <EllipsisIcon size="md" tone="default" />
      </IconButton>
      <CloseIconButton onClick={() => undefined} />
    </Row>
  );
}

function PlateRows(): JSX.Element {
  return (
    <>
      <Row label="Secondary plate (surfaceMuted) at 32 / 40 / 48; each hit area is at least 44">
        <IconButton
          label="Settings"
          size="sm"
          background="surfaceMuted"
          onClick={() => undefined}
        >
          <SettingsIcon size="sm" tone="default" />
        </IconButton>
        <IconButton
          label="Settings"
          background="surfaceMuted"
          onClick={() => undefined}
        >
          <SettingsIcon size="md" tone="default" />
        </IconButton>
        <IconButton
          label="Settings"
          size="lg"
          background="surfaceMuted"
          onClick={() => undefined}
        >
          <SettingsIcon size="lg" tone="default" />
        </IconButton>
      </Row>
      <Row label="Disabled">
        <IconButton label="Settings" disabled onClick={() => undefined}>
          <SettingsIcon size="lg" tone="default" />
        </IconButton>
        <IconButton
          label="Settings"
          disabled
          background="surfaceMuted"
          onClick={() => undefined}
        >
          <SettingsIcon size="md" tone="default" />
        </IconButton>
      </Row>
    </>
  );
}

function TriggerRows(): JSX.Element {
  return (
    <>
      <Row label="Menu trigger (aria-haspopup, expanded)">
        <IconButton
          label="More actions"
          aria-haspopup="menu"
          aria-expanded
          tooltip="default"
          onClick={() => undefined}
        >
          <EllipsisIcon size="md" tone="default" />
        </IconButton>
      </Row>
      <Row label="Avatar trigger">
        <IconButton
          variant="avatar"
          label="Account"
          onClick={() => undefined}
          size={iconButtonPixels(AVATAR_BUTTON_SIZE)}
        >
          <Avatar
            size={avatarPixels(iconButtonAvatarContentSize(AVATAR_BUTTON_SIZE))}
          />
        </IconButton>
      </Row>
    </>
  );
}

export default function IconButtonExample(): JSX.Element {
  return (
    <ExampleRoot>
      <p class="text textCaption">
        {
          'Hover for the tint and the tooltip; Tab for the 2px focus ring. Every icon button has a required label (its accessible name) and a 44px hit area, whatever the disc size.'
        }
      </p>

      <div class="box gap-4">
        <HeaderRow />
        <PlateRows />
        <TriggerRows />
      </div>
    </ExampleRoot>
  );
}
