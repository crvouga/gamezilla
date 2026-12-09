import { useCan } from '@libs/permissions-client-ts/use-can';
import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import {
  DefineBackButton,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import { useNavigationState } from '@pkgs/ui-root-client-ts/app-router';
import { dynamic, type JSX } from '@solidjs/web';
import { type Accessor, createMemo, untrack } from 'solid-js';
import {
  type GameSettings,
  type GameSettingsNode,
  type GameSettingsTree,
  gameSettingsBehind,
  gameSettingsChild,
  gameSettingsHandle,
  gameSettingsNodeShown,
  gameSettingsPermissions,
  gameSettingsRows,
  gameSettingsTree,
} from './game-settings';
import { GameDeviceRows, GamePreferenceRows } from './game-settings-controls';
import {
  type GameSettingsRowView,
  GameSettingsScreenView,
} from './game-settings-screen-view';

function useSettingsPermissions(
  tree: GameSettingsTree
): (permission: AppGrantKey) => boolean {
  const decisions = new Map<AppGrantKey, Accessor<boolean>>(
    gameSettingsPermissions(tree).map((permission) => [
      permission,
      useCan(permission),
    ])
  );
  return (permission) => decisions.get(permission)?.() ?? false;
}

function SettingsTitle(): JSX.Element {
  return <Trans>Settings</Trans>;
}

function settingsControls(
  gameId: string,
  node: GameSettingsNode
): JSX.Element | undefined {
  const opens = node.opens;
  if (opens.kind === 'device') return <GameDeviceRows />;
  if (opens.kind === 'preferences')
    return (
      <GamePreferenceRows
        gameId={gameId}
        place={node.place}
        preferences={opens.preferences}
      />
    );
  return undefined;
}

function GameSettingsGroup(props: {
  gameId: string;
  node: GameSettingsNode;
  can: (permission: AppGrantKey) => boolean;
  onOpen: (place: { readonly screen: string }) => void;
}): JSX.Element {
  const rows = createMemo((): GameSettingsRowView[] =>
    gameSettingsRows(props.node, props.can).map((row) => {
      const Title = row.title;
      const Caption = row.caption;
      return {
        key: row.key,
        title: <Title />,
        caption: Caption === undefined ? undefined : <Caption />,
        testId: gameSettingsHandle(props.gameId, props.node.place, row.key),
        opens: gameSettingsChild(props.node.place, row.key),
      };
    })
  );
  const subtitle = (): (() => JSX.Element) | undefined =>
    props.node.opens.subtitle;
  const Title = dynamic(() => props.node.row?.title ?? SettingsTitle);
  const Subtitle = dynamic(subtitle);
  return (
    <GameSettingsScreenView
      place={props.node.place}
      title={<Title />}
      subtitle={subtitle() === undefined ? undefined : <Subtitle />}
      rows={rows()}
      controls={settingsControls(props.gameId, props.node)}
      onOpen={props.onOpen}
    />
  );
}

/**
 * A game's settings in a space: the platform draws the tree of rows the
 * game declared (`GameClient.settings`). Which group
 * shows is this device's own place; Back walks up the tree and, from the
 * root, returns to the game's menu.
 */
export function GameSettingsScreen(props: {
  gameId: string;
  settings: GameSettings;
  onBack: () => void;
}): JSX.Element {
  const tree = untrack(() => gameSettingsTree(props.settings));
  const nav = useScreenPlace(
    tree.places,
    () => 'open' as const,
    useNavigationState('game-settings-place')
  );
  const can = useSettingsPermissions(tree);
  const choices = useGameChoicesName();
  const node = createMemo(() => gameSettingsNodeShown(tree, nav.place(), can));
  const back = (): boolean => {
    const behind = gameSettingsBehind(tree, node().place);
    if (behind === null) return false;
    nav.open(behind);
    return true;
  };
  return (
    <>
      <DefineBackButton
        onPress={() => {
          if (!back()) props.onBack();
        }}
        label={node().parent === null ? choices() : undefined}
      />
      <GameSettingsGroup
        gameId={props.gameId}
        node={node()}
        can={can}
        onOpen={nav.open}
      />
    </>
  );
}
