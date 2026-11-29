/** @jsxImportSource @solidjs/web */

import { ActionTile } from '@pkgs/ui-root-client-ts/action-tile';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { PlusIcon, UserPlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

export default function ActionTileExample(): JSX.Element {
  return (
    <ExampleRoot>
      <ExampleSection title="Neutral, primary">
        <StackHorizontal gap="lg" align="center">
          <ActionTile icon={UserPlusIcon} />
          <ActionTile icon={PlusIcon} tone="primary" />
        </StackHorizontal>
      </ExampleSection>
      <ExampleSection title="At the end of a row whose press acts at once">
        <MenuSection title="People in this space">
          <MenuRow
            leading={<Avatar size={48} initials="JP" />}
            title="jordan_plays"
            caption="Invite to play"
            trailing={<ActionTile icon={UserPlusIcon} />}
            onClick={() => undefined}
          />
          <MenuRow
            leading={<Avatar size={48} initials="M" />}
            title="morgan"
            caption="Invite to play"
            trailing={<ActionTile icon={UserPlusIcon} />}
            onClick={() => undefined}
          />
        </MenuSection>
      </ExampleSection>
    </ExampleRoot>
  );
}
