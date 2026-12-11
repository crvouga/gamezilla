import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import {
  CompassIcon,
  EyeIcon,
  Gamepad2Icon,
  LayoutGridIcon,
  PaintbrushIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  SquareStackIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { dynamic, type JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import type { GameSettingsPlace } from './game-settings';

export type GameSettingsRowView = {
  readonly key: string;
  readonly title: JSX.Element;
  readonly caption?: JSX.Element | undefined;
  readonly testId: string;
  readonly opens: GameSettingsPlace;
};

export type GameSettingsScreenViewProps = {
  /** The group shown: the settings' root, or one a row opened. */
  readonly place: GameSettingsPlace;
  /** The group's name: "Settings" for the root, else its row's title. */
  readonly title: JSX.Element;
  /** One line under the name. */
  readonly subtitle?: JSX.Element | undefined;
  /** The rows the person may see, in the order the game declared. */
  readonly rows: readonly GameSettingsRowView[];
  /**
   * The controls of a group that holds settings rather than rows leading
   * onward: the platform draws them as menu rows in one section.
   */
  readonly controls?: JSX.Element | undefined;
  readonly onOpen: (place: GameSettingsPlace) => void;
};

const GROUP_ICONS: Readonly<Record<string, IconComponent>> = {
  aiming: CompassIcon,
  board: LayoutGridIcon,
  court: LayoutGridIcon,
  appearance: PaintbrushIcon,
  controls: SlidersHorizontalIcon,
  steering: SlidersHorizontalIcon,
  view: EyeIcon,
  table: SquareStackIcon,
  hand: SquareStackIcon,
  gameplay: Gamepad2Icon,
  moves: Gamepad2Icon,
};

function GroupIcon(props: { readonly key: string }): JSX.Element {
  const Glyph = dynamic(() => GROUP_ICONS[props.key] ?? SettingsIcon);
  return <Glyph size="md" />;
}

/**
 * One group of a game's settings, presentational: a hub of the rows the
 * game declared as data, each leading onward to a nested group.
 * A group none of whose rows the person
 * may see says so instead of standing blank. `GameSettingsScreen` reads the
 * game's tree, hides rows by permission and keeps the place.
 */
export function GameSettingsScreenView(
  props: GameSettingsScreenViewProps
): JSX.Element {
  return (
    <EmbeddedScreen
      screenId="game-settings"
      title={props.title}
      subtitle={props.subtitle}
      dataSet={{ testid: 'game-settings', place: props.place.screen }}
    >
      <Show
        when={props.controls === undefined}
        fallback={<MenuSection>{props.controls}</MenuSection>}
      >
        <Show
          when={props.rows.length > 0}
          fallback={
            <EmptyState
              variant="compact"
              role="status"
              title={<Trans>Nothing to open here</Trans>}
              body={
                <Trans>
                  None of these settings are available to you. Go back to choose
                  something else.
                </Trans>
              }
              dataSet={{ testid: 'game-settings-empty' }}
            />
          }
        >
          <MenuSection>
            <For each={props.rows}>
              {(row) => (
                <MenuRow
                  leading={<GroupIcon key={row.key} />}
                  iconTone="brand"
                  title={row.title}
                  caption={row.caption}
                  onClick={() => props.onOpen(row.opens)}
                  dataSet={{ testid: row.testId }}
                />
              )}
            </For>
          </MenuSection>
        </Show>
      </Show>
    </EmbeddedScreen>
  );
}
