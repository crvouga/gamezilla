import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ColorTokenName } from '@pkgs/ui-root-shared-ts/colors-types';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { bestOnColor } from '@pkgs/ui-root-shared-ts/contrast';
import { cssPx } from '@pkgs/ui-root-shared-ts/css-px';
import { resolveColor } from '@pkgs/ui-root-shared-ts/resolve-color';
import type { JSX } from '@solidjs/web';
import { Avatar as SdkAvatar } from '@ui-sdk/solid/avatar';
import { createMemo, Show } from 'solid-js';
import { AvatarFace } from '../avatar-face/index';
import type { IconComponent } from '../create-icon/index';
import { iconPixels } from '../create-icon/index';
import { UserIcon } from '../icons';
import { useThemeTokens } from '../theme-context/index';
import {
  type AVATAR_TONES,
  avatarTone,
  YOUR_AVATAR_TONE,
} from './avatar-identity';

export {
  AVATAR_TONES,
  type AvatarTone,
  avatarInitials,
  avatarTone,
  YOUR_AVATAR_TONE,
} from './avatar-identity';

export const AVATAR_SIZES = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 56,
  xl: 96,
  '2xl': 160,
} as const;

export type AvatarSizeName = keyof typeof AVATAR_SIZES;

export type AvatarPixels = number;

export function avatarPixels(value: number): AvatarPixels {
  return value;
}

export function avatarSizePx(
  size: AvatarPixels | AvatarSizeName | undefined
): number {
  if (size === undefined) return AVATAR_SIZES.md;
  return typeof size === 'number' ? size : AVATAR_SIZES[size];
}

export type AvatarKind = 'person' | 'bot' | 'guest' | 'emptySeat';

export const AVATAR_SEAT_COLORS = [
  'player1',
  'player2',
  'player3',
  'player4',
  'player5',
  'player6',
  'player7',
  'player8',
] as const satisfies readonly ColorTokenName[];

export type AvatarSeatColor = (typeof AVATAR_SEAT_COLORS)[number];

const SEAT_RING: Readonly<Record<AvatarSeatColor, string>> = {
  player1: 'border-player1',
  player2: 'border-player2',
  player3: 'border-player3',
  player4: 'border-player4',
  player5: 'border-player5',
  player6: 'border-player6',
  player7: 'border-player7',
  player8: 'border-player8',
};

const QUIET_PLATE = 'surfaceMuted';
const DEFAULT_PLATE = 'avatarBottom';
const QUIET_RING = 'outline';
const BOT_INK = 'icon';

type AvatarRing =
  | (typeof AVATAR_TONES)[number]['ring']
  | typeof YOUR_AVATAR_TONE.ring;

const INITIALS_RING: Readonly<Record<AvatarRing, string>> = {
  outline: 'border border-outline',
  info: 'border border-info',
  success: 'border border-success',
  warning: 'border border-warning',
  tint: 'border border-tint',
};

export type AvatarProps = {
  /** Who holds the place. Defaults to `person`. */
  kind?: AvatarKind | undefined;
  /** The person's own face: the soft tint plate and ink. */
  you?: boolean | undefined;
  /** The seat's player color, drawn as the ring. */
  seatColor?: AvatarSeatColor | undefined;
  /**
   * The accent ring (2px `tint`): the one who runs the place, such as a
   * space's host outside a game. A `seatColor` takes precedence.
   */
  accentRing?: boolean | undefined;
  /** Diameter: pixels or a named step. Defaults to `md` (40). */
  size?: AvatarPixels | AvatarSizeName | undefined;
  /**
   * The ring around the face: the hairline, or an initials face's 3:1 tone
   * ring. Defaults to `true`.
   */
  ring?: boolean | undefined;
  /**
   * Background color token. Defaults to the quiet `'surfaceMuted'` plate
   * (`'tintSubtle'` for `you`). Not used by an empty seat.
   */
  background?: string | undefined;
  /**
   * Foreground (icon / initials / placeholder) color token. When omitted it
   * is auto-derived from `background` for a contrast-safe label in both
   * schemes; the placeholder instead sits one tone off its plate.
   */
  foreground?: string | undefined;
  /**
   * Raw SVG XML string (e.g. from a generative avatar library such as
   * DiceBear). Highest-priority content source. Trusted markup only.
   */
  svg?: string | null | undefined;
  /** Image URL to render inside the circle. */
  uri?: string | undefined;
  /**
   * Accessible name: who this is. A bot, guest or empty seat adds its kind
   * (and has a name without one); a person without `alt` is decorative.
   */
  alt?: string | undefined;
  /** 1–2 character text fallback (truncated to 2 chars); see `avatarInitials`. */
  initials?: string | undefined;
  /**
   * Stable identity (a profile id or handle) that tints an initials face
   * with one of the `AVATAR_TONES`, so different people read apart at a
   * glance. The same key always gives the same tone. Ignored for `you`,
   * an explicit `background`, and faces that are not initials.
   */
  tintKey?: string | undefined;
  /** Icon glyph for a plate that is not a person (a game, a device). */
  icon?: IconComponent | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function isNonEmpty(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.length > 0;
}

function wearsDefaultPlate(
  props: AvatarProps,
  tinted: boolean,
  placeholder: boolean
): boolean {
  return (
    props.background === undefined &&
    props.you !== true &&
    !tinted &&
    (initialsFace(props, props.kind ?? 'person') || placeholder)
  );
}

function tintedInitials(props: AvatarProps, kind: AvatarKind): boolean {
  return (
    isNonEmpty(props.tintKey) &&
    isNonEmpty(props.initials) &&
    props.you !== true &&
    props.background === undefined &&
    (kind === 'person' || kind === 'guest') &&
    !isNonEmpty(props.svg) &&
    !isNonEmpty(props.uri)
  );
}

function initialsFace(props: AvatarProps, kind: AvatarKind): boolean {
  return (
    isNonEmpty(props.initials) &&
    props.background === undefined &&
    (kind === 'person' || kind === 'guest') &&
    !isNonEmpty(props.svg) &&
    !isNonEmpty(props.uri)
  );
}

function ringClass(
  avatar: Pick<AvatarProps, 'kind' | 'seatColor' | 'ring' | 'accentRing'>,
  initialsRing: AvatarRing | undefined
): string {
  const dashed = avatar.kind === 'emptySeat' ? ' border-dashed' : '';
  if (avatar.seatColor !== undefined) {
    return `border-2 ${SEAT_RING[avatar.seatColor]}${dashed}`;
  }
  if (avatar.accentRing === true) return `border-2 border-tint${dashed}`;
  if (avatar.kind === 'emptySeat') {
    return 'border-2 border-dashed border-outline';
  }
  if (avatar.ring === false) return '';
  return initialsRing === undefined
    ? 'border border-border'
    : INITIALS_RING[initialsRing];
}

function useAvatarName(props: AvatarProps): () => string | undefined {
  const { t } = useLingui();
  return () => {
    const alt = isNonEmpty(props.alt) ? props.alt : undefined;
    if (props.kind === 'bot') {
      return alt === undefined ? t`Bot` : t`${alt}, bot`;
    }
    if (props.kind === 'guest') {
      return alt === undefined ? t`Guest` : t`${alt}, guest`;
    }
    if (props.kind === 'emptySeat') return alt ?? t`Open seat`;
    return alt;
  };
}

function GuestMark(props: { size: number }): JSX.Element {
  const diameter = (): number =>
    Math.max(12, Math.round((props.size * 0.4) / 4) * 4);
  return (
    <span
      class="box absolute right-0 bottom-0 rounded-full border border-border bg-surface items-center justify-center"
      data-avatar-mark="guest"
      style={{ width: cssPx(diameter()), height: cssPx(diameter()) }}
    >
      <UserIcon
        size={iconPixels(Math.round(diameter() * 0.7))}
        tone="secondary"
      />
    </span>
  );
}

type ToneEntry = (typeof AVATAR_TONES)[number];

function nonEmptyOrUndefined(
  value: string | null | undefined
): string | undefined {
  return isNonEmpty(value) ? value : undefined;
}

function flag(on: boolean): 'true' | undefined {
  return on ? 'true' : undefined;
}

function avatarPlaceholder(props: AvatarProps, kind: AvatarKind): boolean {
  return (
    (kind === 'person' || kind === 'guest') &&
    !isNonEmpty(props.svg) &&
    !isNonEmpty(props.uri) &&
    !isNonEmpty(props.initials) &&
    props.icon === undefined
  );
}

function avatarBackground(
  props: AvatarProps,
  tone: ToneEntry | undefined,
  defaultPlate: boolean
): string {
  if (props.background !== undefined) return props.background;
  if (props.you === true) return YOUR_AVATAR_TONE.plate;
  return tone?.plate ?? (defaultPlate ? DEFAULT_PLATE : QUIET_PLATE);
}

function avatarInk(
  props: AvatarProps,
  kind: AvatarKind,
  tone: ToneEntry | undefined
): string | undefined {
  if (props.foreground !== undefined) return props.foreground;
  if (props.you === true) return YOUR_AVATAR_TONE.ink;
  if (kind === 'bot') return BOT_INK;
  return tone?.ink;
}

function avatarInitialsRing(
  props: AvatarProps,
  kind: AvatarKind,
  tone: ToneEntry | undefined
): AvatarRing | undefined {
  if (!initialsFace(props, kind)) return undefined;
  if (props.you === true) return YOUR_AVATAR_TONE.ring;
  return tone?.ring ?? QUIET_RING;
}

type AvatarPaint = {
  kind: AvatarKind;
  tone: ToneEntry | undefined;
  placeholder: boolean;
  defaultPlate: boolean;
  background: string;
  ink: string | undefined;
  initialsRing: AvatarRing | undefined;
};

function avatarKind(avatar: Pick<AvatarProps, 'kind'>): AvatarKind {
  return avatar.kind ?? 'person';
}

function tintKeyOf(avatar: Pick<AvatarProps, 'tintKey'>): string {
  return avatar.tintKey ?? '';
}

function avatarPaint(props: AvatarProps): AvatarPaint {
  const kind = avatarKind(props);
  const tone = tintedInitials(props, kind)
    ? avatarTone(tintKeyOf(props))
    : undefined;
  const placeholder = avatarPlaceholder(props, kind);
  const defaultPlate = wearsDefaultPlate(
    props,
    tone !== undefined,
    placeholder
  );
  return {
    kind,
    tone,
    placeholder,
    defaultPlate,
    background: avatarBackground(props, tone, defaultPlate),
    ink: avatarInk(props, kind, tone),
    initialsRing: avatarInitialsRing(props, kind, tone),
  };
}

function avatarForeground(
  paint: AvatarPaint,
  tokens: ReturnType<typeof useThemeTokens>
): string {
  if (paint.ink !== undefined) {
    return resolveColor(paint.ink, tokens.colors) ?? paint.ink;
  }
  const raw =
    resolveColor(paint.background, tokens.palette()) ?? paint.background;
  return bestOnColor(raw).fg;
}

/**
 * `Avatar` -- the round face of whoever (or whatever) holds a place.
 *
 * Four kinds, so nobody draws their own:
 * - `person` (default): their picture, else their initials, else the person
 *   placeholder -- a filled head and shoulders on a quiet plate, cropped by
 *   the circle. A person with no picture is never an outlined icon in a ring.
 * - `bot`: the bot glyph on the quiet plate, never a person.
 * - `guest`: a person's face (usually the placeholder) with a small guest
 *   mark at its lower end.
 * - `emptySeat`: an open seat -- a dashed `outline` ring and nobody in it.
 *
 * Bots, guests and empty seats always carry an accessible name (`Bot`,
 * `Guest`, `Open seat`, or `alt` with the kind added); a person is named by
 * `alt` and is decorative without it.
 *
 * `tintKey` gives an initials face one of the soft `AVATAR_TONES`, picked
 * from a stable identity, so a list of people without pictures does not read
 * as one repeated face. Pair it with `avatarInitials(name)`. An initials face
 * wears its tone's ring (the `outline` ring untinted, the accent ring for
 * `you`) instead of the hairline: a soft plate alone nearly vanishes into a
 * dark card, and the ring holds 3:1 against it.
 *
 * `you` marks the person's own face: the `tintSubtle` plate with initials
 * (or the placeholder) in `onPrimarySoft`. `seatColor` draws the seat's
 * player color (`player1`..`player8`) as the ring, when a game supplies one.
 *
 * Always round. By default a 1px hairline `border` ring keeps faces enclosed
 * on any surface; `ring={false}` drops it where a host already draws one.
 * Outer diameter stays `size` (border-box); the face is clipped inside the
 * ring. Source priority for a person: `svg` > `uri` > `initials` > `icon` >
 * the placeholder. `icon` is for a plate that is not a person: a game, a
 * device.
 *
 * @example
 * ```tsx
 * <Avatar uri={photo} alt="Jane" size="md" />
 * <Avatar initials="JD" you />
 * <Avatar initials={avatarInitials('jordan_plays')} tintKey={userId} />
 * <Avatar kind="bot" alt="Stockfish" seatColor="player2" />
 * <Avatar kind="guest" />
 * <Avatar kind="emptySeat" />
 * ```
 */
export function Avatar(props: AvatarProps): JSX.Element {
  const tokens = useThemeTokens();
  const name = useAvatarName(props);
  const size = () => avatarSizePx(props.size);
  const paint = createMemo(() => avatarPaint(props));
  const foreground = createMemo(() => avatarForeground(paint(), tokens));
  const kind = (): AvatarKind => paint().kind;
  return (
    <SdkAvatar
      class={`box avatarMedallion inline-flex shrink-0 rounded-full items-center justify-center ${ringClass({ kind: props.kind, seatColor: props.seatColor, ring: props.ring, accentRing: props.accentRing }, paint().initialsRing)}`}
      data-kind={kind()}
      data-you={flag(props.you === true)}
      data-seat-color={props.seatColor}
      data-accent-ring={flag(props.accentRing === true)}
      data-tone={paint().tone?.plate}
      data-ring={paint().initialsRing}
      data-placeholder={flag(paint().placeholder)}
      data-default-plate={flag(paint().defaultPlate)}
      {...dataAttrs({ component: 'Avatar', ...props.dataSet })}
      role={name() === undefined ? undefined : 'img'}
      aria-label={name()}
      aria-hidden={name() === undefined ? 'true' : undefined}
      style={{
        'background-color':
          kind() === 'emptySeat'
            ? undefined
            : (resolveColor(paint().background, tokens.colors) ??
              paint().background),
        width: cssPx(size()),
        height: cssPx(size()),
      }}
    >
      <Show when={kind() !== 'emptySeat'}>
        <AvatarFace
          bot={kind() === 'bot'}
          size={size()}
          svg={nonEmptyOrUndefined(props.svg)}
          uri={nonEmptyOrUndefined(props.uri)}
          initials={nonEmptyOrUndefined(props.initials)}
          icon={props.icon}
          color={foreground()}
          placeholderFill={
            paint().ink === undefined && !paint().defaultPlate
              ? undefined
              : foreground()
          }
        />
      </Show>
      <Show when={kind() === 'guest'}>
        <GuestMark size={size()} />
      </Show>
    </SdkAvatar>
  );
}
