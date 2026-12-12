import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { BoardViewActions } from '@pkgs/space-ui-client-ts/space-shell';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  CheckCheckIcon,
  EllipsisIcon,
  FlagIcon,
  HistoryIcon,
  ListIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Popover } from '@pkgs/ui-root-client-ts/popover';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { createFrameChoices, FrameChoiceRow } from './game-frame-choice';
import { recordPlayed } from './game-frame-moves-view';
import { FrameErrorView } from './game-frame-status-view';
import type { FramePlaceProps } from './game-session-screen-view';
import type { RailCommands } from './use-rail-commands';

type Props = FramePlaceProps;

type Choices = ReturnType<typeof createFrameChoices>;

function DrawCommand(props: {
  readonly choices: Choices;
  readonly play: Props['play'];
  readonly onChoose: Props['onChoose'];
}): JSX.Element {
  return (
    <MenuSection>
      <FrameChoiceRow
        choices={props.choices}
        id="game-session-offer"
        leading={<CheckCheckIcon size="md" />}
        iconTone="success"
        title={<Trans>Offer draw</Trans>}
        caption={
          <Show when={props.play.offerAgainLater}>
            <Trans>You may offer again after your next move.</Trans>
          </Show>
        }
        disabled={!props.play.canOfferDraw}
        operation={() => props.onChoose({ operation: 'offer' })}
      />
    </MenuSection>
  );
}

function LookingCommands(props: {
  readonly record: Props['record'];
  readonly onOpen: Props['onOpen'];
  readonly onOpenHistory: Props['onOpenHistory'];
}): JSX.Element {
  return (
    <MenuSection>
      <Show when={recordPlayed(props.record)}>
        <MenuRow
          leading={<ListIcon size="md" />}
          iconTone="info"
          title={<Trans>Review moves</Trans>}
          onClick={() => props.onOpen({ screen: 'moves' })}
          dataSet={{ testid: 'game-session-review-moves' }}
        />
      </Show>
      <Show when={props.record?.history}>
        <MenuRow
          leading={<HistoryIcon />}
          iconTone="brand"
          title={<Trans>History and stats</Trans>}
          onClick={() => props.onOpenHistory()}
          dataSet={{ testid: 'game-session-history-stats' }}
        />
      </Show>
    </MenuSection>
  );
}

function EndingCommands(props: {
  readonly play: Props['play'];
  readonly onConfirm: Props['onConfirm'];
}): JSX.Element {
  return (
    <MenuSection>
      <Show when={props.play.canResign}>
        <MenuRow
          leading={<FlagIcon size="md" tone="destructive" />}
          title={<Trans>Resign</Trans>}
          tone="destructive"
          hideChevron
          onClick={() => props.onConfirm('resign')}
          dataSet={{ testid: 'game-session-resign' }}
        />
      </Show>
      <Show when={props.play.canCancel}>
        <MenuRow
          leading={<XIcon size="md" tone="destructive" />}
          title={<Trans>Cancel game</Trans>}
          tone="destructive"
          hideChevron
          onClick={() => props.onConfirm('cancel')}
          dataSet={{ testid: 'game-session-cancel' }}
        />
      </Show>
    </MenuSection>
  );
}

function MenuCommands(props: Props): JSX.Element {
  const choices = createFrameChoices(() => props.onClose());
  const ending = (): boolean => props.play.canResign || props.play.canCancel;
  const looking = (): boolean =>
    recordPlayed(props.record) || props.record?.history === true;
  return (
    <>
      <Show when={props.place.screen === 'commands'}>
        <FrameErrorView text={props.error} />
      </Show>
      {props.otherGame}
      <Show when={props.play.canOfferDraw || props.play.offerAgainLater}>
        <DrawCommand
          choices={choices}
          play={props.play}
          onChoose={props.onChoose}
        />
      </Show>
      <Show when={looking()}>
        <LookingCommands
          record={props.record}
          onOpen={props.onOpen}
          onOpenHistory={props.onOpenHistory}
        />
      </Show>
      <Show when={ending()}>
        <EndingCommands play={props.play} onConfirm={props.onConfirm} />
      </Show>
    </>
  );
}

function CommandsMenu(props: Props): JSX.Element {
  return (
    <Popover
      label={t`Game menu`}
      size="md"
      placement="top-end"
      testId="game-session-stage-menu"
      open={props.place.screen === 'commands'}
      onOpenChange={(open) => {
        if (open) props.onOpen({ screen: 'commands' });
        else if (props.place.screen === 'commands') props.onClose();
      }}
      trigger={(trigger) => (
        <Button
          title={<Trans>Game menu</Trans>}
          variant="outline"
          intent="neutral"
          icon={EllipsisIcon}
          onClick={() => trigger.onPress()}
          aria-haspopup={trigger['aria-haspopup']}
          aria-expanded={trigger['aria-expanded']}
          aria-controls={trigger['aria-controls']}
          dataSet={{ testid: 'game-session-commands' }}
        />
      )}
    >
      <StackVertical gap="md">
        <MenuCommands {...props} />
        <Button
          title={<Trans>Back to the game</Trans>}
          variant="solid"
          onClick={() => props.onClose()}
          dataSet={{ testid: 'game-session-resume' }}
        />
      </StackVertical>
    </Popover>
  );
}

type BarProps = Props & { readonly rail: RailCommands };

function reservedSlots(props: Props): number {
  const play = props.play;
  return (
    play.sessionActions.length +
    Number(!!props.canFlip) +
    Number(props.viewerSide === null) +
    Number(!!props.coach && props.coach.hintable !== false) +
    Number(play.heldResign) +
    Number(play.heldOfferDraw) +
    Number(play.canClaimWin) +
    (play.canAnswerDraw ? 2 : 0) +
    Number(play.canOfferDraw) +
    Number(play.canResign && !play.canAnswerDraw)
  );
}

function optionalActions(props: Props) {
  return [
    ...(recordPlayed(props.record) ? ['moves'] : []),
    ...(props.record?.history ? ['history'] : []),
    ...(props.play.canAnswerDraw && props.play.canResign ? ['resign'] : []),
    ...(props.play.canCancel ? ['cancel'] : []),
  ];
}

export function compactChoices(props: Props, rail: RailCommands) {
  const choices = optionalActions(props);
  const required =
    !!props.otherGame || props.play.offerAgainLater || props.stopped;
  const room = rail.slots() - reservedSlots(props);
  const menu =
    required || room < choices.length || props.place.screen === 'commands';
  return {
    menu,
    direct:
      props.place.screen === 'commands'
        ? []
        : choices.slice(0, Math.max(0, room - Number(menu))),
  };
}

function CompactCommands(props: BarProps): JSX.Element {
  const choices = createMemo(() => compactChoices(props, props.rail));
  return (
    <>
      <Show when={choices().direct.includes('moves')}>
        <Button
          title={<Trans>Moves</Trans>}
          icon={ListIcon}
          variant="outline"
          intent="neutral"
          onClick={() => props.onOpen({ screen: 'moves' })}
          dataSet={{ testid: 'game-session-review-moves' }}
        />
      </Show>
      <Show when={choices().direct.includes('history')}>
        <Button
          title={<Trans>History</Trans>}
          aria-label={t`History and stats`}
          icon={HistoryIcon}
          variant="outline"
          intent="neutral"
          onClick={props.onOpenHistory}
          dataSet={{ testid: 'game-session-history-stats' }}
        />
      </Show>
      <Show when={choices().direct.includes('resign')}>
        <Button
          title={<Trans>Resign</Trans>}
          icon={FlagIcon}
          variant="outline"
          intent="danger"
          onClick={() => props.onConfirm('resign')}
          dataSet={{ testid: 'game-session-resign' }}
        />
      </Show>
      <Show when={choices().direct.includes('cancel')}>
        <Button
          title={<Trans>Cancel game</Trans>}
          icon={XIcon}
          variant="outline"
          intent="danger"
          onClick={() => props.onConfirm('cancel')}
          dataSet={{ testid: 'game-session-cancel' }}
        />
      </Show>
      <Show when={choices().menu}>
        <CommandsMenu {...props} />
      </Show>
    </>
  );
}

export function FrameGameMenu(props: BarProps): JSX.Element {
  return (
    <>
      <BoardViewActions canFlip={props.canFlip} />
      <Show
        when={props.rail.inline()}
        fallback={<CompactCommands {...props} />}
      >
        <StackVertical
          gap="md"
          dataSet={{ testid: 'game-session-commands-inline' }}
        >
          <MenuCommands {...props} />
        </StackVertical>
      </Show>
    </>
  );
}
