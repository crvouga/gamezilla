import {
  deck,
  suits as deckSuits,
  type PlayingSuit,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  emitCue,
  type UiCueChoice,
  type UiCuePort,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, createSignal, For, Show } from 'solid-js';
import styles from './card-table.module.css';
import componentStyles from './card-table-details.module.css';
import { createHandFocus } from './hand-focus';
import { CardTableContext } from './table-context';

export type CardSuit = PlayingSuit;
export type CardTablePosition = 'bottom' | 'left' | 'top' | 'right';

export type CardTableCard = {
  readonly id: string;
  readonly rank: string;
  readonly suit: CardSuit;
  readonly suitName: string;
  readonly label: string;
};

export type CardTableSeat = {
  readonly position: CardTablePosition;
  readonly name: string;
  readonly facts: readonly string[];
  readonly active: boolean;
  readonly played: CardTableCard | null;
  readonly won?: string | undefined;
  readonly gain?: string | undefined;
  readonly testId: string;
  readonly player?: JSX.Element | undefined;
  readonly status?: string | undefined;
};

export type CardTableHandCard = CardTableCard & {
  readonly points?: { mark: string; label: string } | undefined;
  readonly enabled: boolean;
  readonly selected: boolean | null;
  readonly refusal?: string | undefined;
};

export type CardTableAction = {
  readonly label: string;
  readonly status?: string | undefined;
  readonly enabled: boolean;
  readonly pending?: boolean | undefined;
  readonly testId: string;
  readonly onActivate: () => void;
};

export type CardTableProps = {
  readonly label: string;
  readonly hearts?: {
    zoom: string;
    fit: string;
    input: {
      view: () => { x: number; y: number; scale: number };
      bind: (element: HTMLElement) => void;
      toggle: () => void;
    };
  };
  /** Disclosure label for the player table while passing on short phones. */
  readonly tableSummary?: string | undefined;
  readonly testId: string;
  readonly seats: readonly CardTableSeat[];
  /** What the table is doing now, in words. */
  readonly center: string;
  /**
   * The host already shows `center` beside the table (a game's turn line):
   * the table keeps saying it to a listener but draws it only once.
   */
  readonly centerSpokenOnly?: boolean | undefined;
  /**
   * Tricks are being played: the trick in the middle of the table shows
   * an empty place for each seat yet to play. While cards are chosen or
   * passed nothing is played, and the middle of the table stays quiet.
   */
  readonly trick?: boolean | undefined;
  readonly hand: readonly CardTableHandCard[];
  readonly handLabel: string;
  readonly review?: JSX.Element;
  /** Visible guidance immediately above the hand. */
  readonly handInstruction?: string | undefined;
  /**
   * While the hand cannot be played because it is not the person's turn:
   * why, said once above the hand. The hand is marked inactive as a whole,
   * not card by card, and pressing a card announces this.
   */
  readonly handWaiting?: string | undefined;
  readonly cardTestId: (id: string) => string;
  readonly onCard: (id: string) => void;
  readonly action?: CardTableAction | undefined;
  /**
   * While cards are chosen to pass: the middle of the table shows where
   * they go (`Passing left`) and a place for each, filled as they are chosen.
   */
  readonly pass?: CardTablePass | undefined;
  readonly dataSet?: ComponentDataSet | undefined;
};

export type CardTablePass = {
  readonly label: string;
  readonly size: number;
  readonly cards: readonly CardTableCard[];
};

function spokenName(card: CardTableCard): string {
  return `${card.rank} ${card.suitName}, ${card.label}`;
}

function CardFace(props: { card: CardTableCard }): JSX.Element {
  return (
    <>
      <span class={styles['index']}>{props.card.rank}</span>{' '}
      <span aria-hidden="true" class={styles['suit']}>
        <svg viewBox="0 0 24 24">
          <title>{deckSuits[props.card.suit].symbol}</title>
          <path
            d={deckSuits[props.card.suit].path}
            fill={deckSuits[props.card.suit].ink}
          />
        </svg>
      </span>{' '}
      <span class={styles['spoken']}>{props.card.suitName}</span>
    </>
  );
}

function Seat(props: { seat: () => CardTableSeat; trick: boolean }) {
  const seat = () => props.seat();
  return (
    <section
      class={[styles['seat'], componentStyles['seat']]}
      data-winner={String(seat().won !== undefined)}
      data-trick={String(props.trick)}
      data-player={String(seat().player !== undefined)}
      data-position={seat().position}
      data-active={String(seat().active)}
      data-testid={seat().testId}
      aria-label={seat().name}
      aria-current={seat().active ? 'step' : undefined}
    >
      <Show
        when={seat().player}
        fallback={<span class={styles['name']}>{seat().name}</span>}
      >
        {seat().player}
      </Show>
      <span class={[styles['facts'], componentStyles['facts']]}>
        <For keyed={false} each={seat().facts}>
          {(fact) => (
            <span class={[styles['fact'], componentStyles['fact']]}>
              {fact()}
            </span>
          )}
        </For>
        <Show when={seat().status}>
          {(status) => (
            <span
              class={
                seat().player === undefined ? styles['fact'] : styles['spoken']
              }
            >
              {status()}
            </span>
          )}
        </Show>
      </span>
      <Show when={seat().gain}>
        {(gain) => <span class={componentStyles['gain']}>{gain()}</span>}
      </Show>
    </section>
  );
}

function Trick(props: {
  seats: readonly CardTableSeat[];
  trick: boolean;
}): JSX.Element {
  return (
    <div
      class={[styles['trick'], componentStyles['trick']]}
      data-trick={String(props.trick)}
    >
      <For keyed={false} each={props.seats}>
        {(seat) => (
          <span
            class={styles['slot']}
            role="group"
            aria-label={seat().name}
            data-position={seat().position}
            data-filled={String(seat().played !== null)}
            data-won={String(seat().won !== undefined)}
          >
            <Show when={seat().played}>
              {(card) => (
                <span
                  class={styles['card']}
                  data-suit={card().suit}
                  role="img"
                  aria-label={[spokenName(card()), seat().won]
                    .filter(Boolean)
                    .join(', ')}
                  data-testid={`${seat().testId}-played`}
                  data-card={card().id}
                >
                  <CardFace card={card()} />
                </span>
              )}
            </Show>
            <Show when={seat().played && seat().won}>
              {(won) => (
                <span class={componentStyles['won']} aria-hidden="true">
                  {won()}
                </span>
              )}
            </Show>
          </span>
        )}
      </For>
    </div>
  );
}

const ONE_ROW_MAX = 7;
const NARROW_ROW = 5;

export function handSplit(suits: readonly string[]): number {
  const count = suits.length;
  if (count <= ONE_ROW_MAX) return count;
  const middle = Math.ceil(count / 2);
  const fits = (top: number): boolean =>
    top <= ONE_ROW_MAX && count - top <= ONE_ROW_MAX;
  const boundaries = suits
    .map((_, at) => at)
    .filter((at) => at > 0 && suits[at] !== suits[at - 1] && fits(at))
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || b - a);
  return boundaries[0] ?? middle;
}

export function handPlace(
  index: number,
  suits: readonly string[]
): { readonly row: 0 | 1; readonly step: number } {
  const top = handSplit(suits);
  const bottom = suits.length - top;
  const wide = Math.max(top, bottom);
  if (index < top) return { row: 0, step: (wide - top) / 2 + index };
  const along = top === bottom ? 0.5 : (wide - bottom) / 2;
  return { row: 1, step: along + index - top };
}

export function handSpan(suits: readonly string[]): number {
  return Math.max(0, ...suits.map((_, at) => handPlace(at, suits).step));
}

function handCardStyle(
  index: number,
  suits: readonly string[]
): JSX.CSSProperties {
  const place = handPlace(index, suits);
  return {
    '--fan-wide': String(Math.abs(index - (suits.length - 1) / 2)),
    '--hand-row': String(place.row),
    '--hand-step': String(place.step),
    '--hand-narrow-row': String(Math.floor(index / NARROW_ROW)),
    '--hand-narrow-step': String(index % NARROW_ROW),
  };
}

function HandCardFace(props: { card: CardTableHandCard }): JSX.Element {
  return (
    <>
      <CardFace card={props.card} />
      <Show when={props.card.points?.mark}>
        {(mark) => (
          <span data-hearts-points="" aria-hidden="true">
            {mark()}
          </span>
        )}
      </Show>
    </>
  );
}

function selectionCue(card: CardTableHandCard): UiCueChoice {
  if (card.selected === null) return 'none';
  return card.selected ? 'cancel' : 'choose';
}

type HandProps = CardTableProps & {
  readonly onRefused: (reason: string) => void;
  readonly reasonId: (reason: string) => string | undefined;
};

type HandFocus = ReturnType<typeof createHandFocus>;

type HandCardProps = {
  readonly card: () => CardTableHandCard;
  readonly index: () => number;
  readonly suits: () => readonly string[];
  readonly focus: HandFocus;
  readonly hand: HandProps;
};

function playCard(props: HandCardProps, cue: UiCuePort): void {
  const card = props.card();
  if (card.enabled) {
    emitCue(cue, selectionCue(card));
    props.focus.markPlayed();
    props.hand.onCard(card.id);
    return;
  }
  const reason = card.refusal ?? props.hand.handWaiting;
  if (reason === undefined) return;
  cue('warning');
  props.hand.onRefused(reason);
}

function HandCard(props: HandCardProps): JSX.Element {
  const cue = useUiCue();
  const card = () => props.card();
  const index = () => props.index();
  return (
    <SdkButton
      type="button"
      class={styles['card']}
      style={handCardStyle(index(), props.suits())}
      data-refused={String(card().refusal !== undefined)}
      data-suit={card().suit}
      data-testid={props.hand.cardTestId(card().id)}
      data-card={card().id}
      aria-label={[spokenName(card()), card().points?.label]
        .filter(Boolean)
        .join(', ')}
      aria-pressed={ariaBoolean(card().selected ?? undefined)}
      aria-disabled={ariaBoolean(!card().enabled)}
      aria-describedby={props.hand.reasonId(
        card().refusal ?? props.hand.handWaiting ?? ''
      )}
      title={card().refusal ?? props.hand.handWaiting}
      tabindex={index() === props.focus.current() ? 0 : -1}
      onFocus={() => props.focus.setCurrent(index())}
      onKeyDown={(event) => props.focus.move(event, index())}
      onClick={() => playCard(props, cue)}
    >
      <HandCardFace card={card()} />
    </SdkButton>
  );
}

function sameList(previous: readonly string[], next: readonly string[]) {
  return (
    previous.length === next.length &&
    next.every((item, i) => item === previous[i])
  );
}

function Hand(props: HandProps): JSX.Element {
  let row: HTMLDivElement | undefined;
  const ids = createMemo(() => props.hand.map((card) => card.id), {
    equals: sameList,
  });
  const suits = createMemo(() => props.hand.map((card) => card.suit), {
    equals: sameList,
  });
  const byId = createMemo(
    () => new Map(props.hand.map((card) => [card.id, card] as const))
  );
  const focus = createHandFocus(ids, () => row);
  return (
    <div
      ref={row}
      class={styles['hand']}
      style={{
        '--hand-span': String(handSpan(suits())),
        '--hand-rows': props.hand.length > ONE_ROW_MAX ? '2' : '1',
        '--hand-narrow-rows': String(
          Math.max(1, Math.ceil(props.hand.length / NARROW_ROW))
        ),
      }}
      role="toolbar"
      aria-label={props.handLabel}
      data-crowded={String(props.hand.length > ONE_ROW_MAX)}
      data-waiting={String(props.handWaiting !== undefined)}
      data-testid={`${props.testId}-hand`}
    >
      <For each={ids()}>
        {(id, index) => (
          <Show when={byId().get(id)}>
            {(card) => (
              <HandCard
                card={card}
                index={index}
                suits={suits}
                focus={focus}
                hand={props}
              />
            )}
          </Show>
        )}
      </For>
    </div>
  );
}

function PassArea(props: { pass: CardTablePass }): JSX.Element {
  const places = createMemo((): readonly (CardTableCard | null)[] => {
    const cards = props.pass.cards;
    return Array.from(
      { length: props.pass.size },
      (_, at) => cards[at] ?? null
    );
  });
  return (
    <div class={[styles['pass'], componentStyles['pass']]} aria-hidden="true">
      <span class={[styles['passLabel'], componentStyles['passLabel']]}>
        {props.pass.label}
      </span>
      <span class={styles['passPlaces']} data-pass-tray="">
        <For keyed={false} each={places()}>
          {(card) => (
            <span class={styles['slot']} data-filled={String(card() !== null)}>
              <Show when={card()}>
                {(shown) => (
                  <span class={styles['card']} data-suit={shown().suit}>
                    <CardFace card={shown()} />
                  </span>
                )}
              </Show>
            </span>
          )}
        </For>
      </span>
    </div>
  );
}

function ActionRow(props: { action: CardTableAction }): JSX.Element {
  const pending = (): boolean => props.action.pending === true;
  return (
    <div class={styles['action']}>
      <p class={styles['actionStatus']} aria-live="polite">
        {props.action.status}
      </p>
      <Button
        title={props.action.label}
        variant={
          pending() ? 'ghost' : props.action.enabled ? 'solid' : 'outline'
        }
        intent={pending() ? 'neutral' : undefined}
        disabled={!props.action.enabled}
        loading={pending()}
        loadingLabel={props.action.label}
        onClick={() => {
          if (!pending()) props.action.onActivate();
        }}
        dataSet={{ testid: props.action.testId }}
      />
    </div>
  );
}

function HandGuidance(
  props: CardTableProps & {
    readonly reasons: readonly string[];
    readonly refusal: string;
  }
): JSX.Element {
  return (
    <>
      <Show
        when={
          props.handInstruction &&
          props.handWaiting === undefined &&
          !props.hand.some((card) => card.refusal !== undefined)
        }
      >
        <p class={styles['guidance']}>{props.handInstruction}</p>
      </Show>
      <Show when={props.handWaiting}>
        {(waiting) => (
          <p
            id={`${props.testId}-waiting`}
            class={styles['guidance']}
            data-emphasis={String(waiting() === props.refusal)}
          >
            {waiting()}
          </p>
        )}
      </Show>
      <For each={props.reasons}>
        {(reason, index) => (
          <p
            class={styles['guidance']}
            data-emphasis={String(reason === props.refusal)}
          >
            <span id={`${props.testId}-reason-${index()}`}>{reason}</span>
          </p>
        )}
      </For>
    </>
  );
}

function HandTray(props: CardTableProps): JSX.Element {
  const [refusal, setRefusal] = createSignal(() => {
    void props.center;
    return '';
  });
  const reasons = createMemo(
    () => [
      ...new Set(
        props.hand.flatMap((card) => (card.refusal ? [card.refusal] : []))
      ),
    ],
    { equals: sameList }
  );
  const reasonId = (reason: string): string | undefined => {
    if (reason !== '' && reason === props.handWaiting)
      return `${props.testId}-waiting`;
    const index = reasons().indexOf(reason);
    return index < 0 ? undefined : `${props.testId}-reason-${index}`;
  };
  return (
    <div class={componentStyles['tray']}>
      <Show when={props.hand.length > 0}>
        <Hand {...props} onRefused={setRefusal} reasonId={reasonId} />
      </Show>
      <p
        class={styles['refusal']}
        role="status"
        data-spoken-only={String(
          reasons().includes(refusal()) || refusal() === props.handWaiting
        )}
        data-testid={`${props.testId}-refusal`}
      >
        {refusal()}
      </p>
      <Show when={props.action}>
        {(action) => <ActionRow action={action()} />}
      </Show>
      {props.review}
      <div class={componentStyles['guide']}>
        <HandGuidance {...props} reasons={reasons()} refusal={refusal()} />
      </div>
    </div>
  );
}

type HeartsControls = NonNullable<CardTableProps['hearts']>;

function requireSeat(
  seats: ReadonlyMap<string, CardTableSeat>,
  id: string
): CardTableSeat {
  const seat = seats.get(id);
  if (!seat) throw new Error('A rendered seat must exist');
  return seat;
}

function heartsPan(hearts: HeartsControls): JSX.CSSProperties {
  return {
    '--hearts-pan-x': `${hearts.input.view().x * 100}%`,
    '--hearts-pan-y': `${hearts.input.view().y * 100}%`,
    '--hearts-scale': String(hearts.input.view().scale),
  };
}

function TableFelt(props: CardTableProps): JSX.Element {
  const seatIds = createMemo(() => props.seats.map((seat) => seat.testId));
  const seatsById = createMemo(
    () => new Map(props.seats.map((seat) => [seat.testId, seat]))
  );
  return (
    <div
      class={[styles['table'], componentStyles['table']]}
      data-game-surface="hearts"
      data-table-felt=""
      role="group"
      aria-label={props.label}
    >
      <For each={seatIds()}>
        {(id) => (
          <Seat
            seat={() => requireSeat(seatsById(), id)}
            trick={props.trick === true}
          />
        )}
      </For>
      <Show when={props.seats.length > 0}>
        <Trick seats={props.seats} trick={props.trick === true} />
      </Show>
      <Show when={props.trick !== true && props.pass}>
        {(pass) => <PassArea pass={pass()} />}
      </Show>
      <p
        class={[styles['center'], componentStyles['center']]}
        data-spoken-only={String(props.centerSpokenOnly === true)}
        aria-live="polite"
        data-testid={`${props.testId}-center`}
      >
        {props.center}
      </p>
    </div>
  );
}

function HeartsNavigation(props: {
  labels: () => HeartsControls;
}): JSX.Element {
  return (
    <div
      data-hearts-navigation={
        props.labels().input.view().scale > 1 ? 'zoomed' : ''
      }
    >
      <Button
        size="sm"
        variant="ghost"
        title={
          props.labels().input.view().scale > 1
            ? props.labels().fit
            : props.labels().zoom
        }
        onClick={props.labels().input.toggle}
      />
    </div>
  );
}

/** Arranges players and cards around the table during a card game. */
export function CardTable(props: CardTableProps): JSX.Element {
  return (
    <div
      class={styles['root']}
      style={{
        '--deck-paper': deck.paper,
        '--deck-felt': deck.felt,
        '--deck-rail': deck.rail,
        '--deck-trim': deck.trim,
        '--deck-black': deck.black,
        '--deck-red': deck.red,
      }}
      data-hearts-table={props.hearts ? '' : undefined}
      ref={(element) => {
        props.hearts?.input.bind(element);
      }}
      data-testid={props.testId}
      {...dataAttrs({ component: 'CardTable', ...props.dataSet })}
    >
      <CardTableContext
        passing={props.pass !== undefined && props.trick !== true}
        summary={props.tableSummary}
        testId={props.testId}
      >
        <div
          data-hearts-viewport={props.hearts ? '' : undefined}
          style={props.hearts && heartsPan(props.hearts)}
        >
          <TableFelt {...props} />
        </div>
      </CardTableContext>
      <HandTray {...props} />
      <Show when={props.hearts}>
        {(labels) => <HeartsNavigation labels={labels} />}
      </Show>
    </div>
  );
}
