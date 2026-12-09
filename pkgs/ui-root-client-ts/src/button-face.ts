import type { UiCue, UiCueChoice } from './theme-context/index';

export type ButtonIntent = 'primary' | 'reward' | 'danger' | 'neutral';
export type ButtonVariant = 'solid' | 'outline' | 'ghost';
/**
 * What a button shows: its label, or a spinner while its action is pending.
 * How the action went is never written on the button; it is a toast or a
 * dialog (see `useToast`, `MutationModal`).
 */
export type ButtonPhase = 'idle' | 'loading';

export type ButtonRenderInput = {
  intent?: ButtonIntent | undefined;
  variant?: ButtonVariant | undefined;
  locked?: boolean | undefined;
  disabled?: boolean | undefined;
  loading?: boolean | undefined;
  onClick?: (() => void) | undefined;
  cue?: UiCueChoice | undefined;
};

export function buttonPhase(input: ButtonRenderInput): ButtonPhase {
  return input.loading === true ? 'loading' : 'idle';
}

export type ButtonFaceName =
  | 'primary'
  | 'reward'
  | 'danger'
  | 'neutral'
  | 'primary-outline'
  | 'reward-outline'
  | 'danger-outline'
  | 'neutral-outline'
  | 'primary-ghost'
  | 'reward-ghost'
  | 'danger-ghost'
  | 'neutral-ghost'
  | 'locked'
  | 'disabled'
  | 'disabled-outline'
  | 'disabled-ghost';

const SOLID_FACE = {
  primary: 'primary',
  reward: 'reward',
  danger: 'danger',
  neutral: 'neutral',
} as const satisfies Record<ButtonIntent, ButtonFaceName>;

const OUTLINE_FACE = {
  primary: 'primary-outline',
  reward: 'reward-outline',
  danger: 'danger-outline',
  neutral: 'neutral-outline',
} as const satisfies Record<ButtonIntent, ButtonFaceName>;

const GHOST_FACE = {
  primary: 'primary-ghost',
  reward: 'reward-ghost',
  danger: 'danger-ghost',
  neutral: 'neutral-ghost',
} as const satisfies Record<ButtonIntent, ButtonFaceName>;

const FACE_BY_VARIANT = {
  solid: SOLID_FACE,
  outline: OUTLINE_FACE,
  ghost: GHOST_FACE,
} as const satisfies Record<
  ButtonVariant,
  Record<ButtonIntent, ButtonFaceName>
>;

function isOutlined(variant: ButtonVariant, intent: ButtonIntent): boolean {
  return variant === 'outline' || (variant === 'solid' && intent === 'neutral');
}

function disabledFaceName(
  variant: ButtonVariant,
  intent: ButtonIntent
): ButtonFaceName {
  if (variant === 'ghost') return 'disabled-ghost';
  return isOutlined(variant, intent) ? 'disabled-outline' : 'disabled';
}

export function buttonFaceName(input: ButtonRenderInput): ButtonFaceName {
  const variant = input.variant ?? 'solid';
  const intent = input.intent ?? 'primary';
  if (input.disabled === true) return disabledFaceName(variant, intent);
  if (input.locked === true) return 'locked';
  return FACE_BY_VARIANT[variant][intent];
}

export type ButtonInteraction = {
  phase: ButtonPhase;
  face: ButtonFaceName;
  nonInteractive: boolean;
  handleClick: (() => void) | undefined;
  pressCue: UiCueChoice;
};

export function buttonInteraction(input: ButtonRenderInput): ButtonInteraction {
  const phase = buttonPhase(input);
  const nonInteractive = (input.disabled ?? false) || phase === 'loading';
  return {
    phase,
    face: buttonFaceName(input),
    nonInteractive,
    handleClick: input.onClick,
    pressCue: buttonPressCue(input),
  };
}

const PRESS_CUE = {
  primary: 'press-primary',
  reward: 'press-primary',
  danger: 'press-destructive',
  neutral: 'press-secondary',
} as const satisfies Record<ButtonIntent, UiCue>;

function buttonPressCue(input: ButtonRenderInput): UiCueChoice {
  if (input.locked === true) return 'warning';
  if (input.cue !== undefined) return input.cue;
  const intent = input.intent ?? 'primary';
  if (input.variant === 'ghost' && intent !== 'danger') return 'press';
  return PRESS_CUE[intent];
}
