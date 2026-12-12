import type {
  PuzzleAutoAdvance,
  PuzzleFeedHistoryFilter,
} from '@libs/game-puzzle-shared-ts/feed-config';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import type { PuzzleFeedSettingsModel } from './puzzle-play-screen-model';

type Choice<Key extends string> = {
  readonly key: Key;
  readonly title: () => JSX.Element;
  readonly caption: () => JSX.Element;
};

const HISTORY: readonly Choice<PuzzleFeedHistoryFilter>[] = [
  {
    key: 'neverSeen',
    title: () => <Trans>Unseen</Trans>,
    caption: () => <Trans>Only puzzles you have never played.</Trans>,
  },
  {
    key: 'any',
    title: () => <Trans>Any</Trans>,
    caption: () => <Trans>Every puzzle, played or not.</Trans>,
  },
  {
    key: 'seen',
    title: () => <Trans>Seen</Trans>,
    caption: () => <Trans>Only puzzles you have played before.</Trans>,
  },
  {
    key: 'failed',
    title: () => <Trans>Failed</Trans>,
    caption: () => <Trans>Only puzzles you failed, to try again.</Trans>,
  },
];

const ADVANCE: readonly Choice<PuzzleAutoAdvance>[] = [
  {
    key: 'off',
    title: () => <Trans>Wait for me</Trans>,
    caption: () => <Trans>The next puzzle starts when you ask.</Trans>,
  },
  {
    key: 'after1s',
    title: () => <Trans>Next after 1 s</Trans>,
    caption: () => <Trans>A solve moves on after one second.</Trans>,
  },
  {
    key: 'immediate',
    title: () => <Trans>Next immediately</Trans>,
    caption: () => <Trans>A solve moves on at once.</Trans>,
  },
];

function ChoiceRows<Key extends string>(props: {
  readonly title: JSX.Element;
  readonly choices: readonly Choice<Key>[];
  readonly selected: Key;
  readonly testId: (key: Key) => string;
  readonly onChoose: (key: Key) => void;
}): JSX.Element {
  return (
    <MenuSection title={props.title}>
      <For each={props.choices}>
        {(choice) => (
          <MenuRow
            title={choice.title()}
            caption={choice.caption()}
            selected={choice.key === props.selected}
            hideChevron
            onClick={() => props.onChoose(choice.key)}
            dataSet={{ testid: props.testId(choice.key) }}
          />
        )}
      </For>
    </MenuSection>
  );
}

/** Which puzzles the feed draws from, by whether they were played. */
export function PuzzleFeedHistoryView(props: {
  readonly feed: PuzzleFeedSettingsModel;
}): JSX.Element {
  return (
    <ChoiceRows
      title={<Trans>Play history</Trans>}
      choices={HISTORY}
      selected={props.feed.config.historyFilter}
      testId={Handles.chessPuzzleFeedHistorySegment}
      onChoose={(historyFilter) => props.feed.onChange({ historyFilter })}
    />
  );
}

/** What happens after a solve. */
export function PuzzleFeedAdvanceView(props: {
  readonly feed: PuzzleFeedSettingsModel;
}): JSX.Element {
  return (
    <ChoiceRows
      title={<Trans>After solving</Trans>}
      choices={ADVANCE}
      selected={props.feed.config.autoAdvance}
      testId={Handles.chessPuzzleFeedAutoAdvanceSegment}
      onChoose={(autoAdvance) => props.feed.onChange({ autoAdvance })}
    />
  );
}
