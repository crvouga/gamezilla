import type { IconComponent } from './create-icon/index';
import { CircleCheckIcon, XIcon } from './icons';
import type { UiCue, UiCueChoice } from './theme-context/index';

export type ButtonIntent = 'primary' | 'reward' | 'danger' | 'neutral';
export type ButtonVariant = 'solid' | 'outline' | 'ghost';
export type ButtonFeedback = 'idle' | 'loading' | 'success' | 'error';

export type ButtonRenderInput = {
  intent?: ButtonIntent | undefined;
  variant?: ButtonVariant | undefined;
  locked?: boolean | undefined;
  disabled?: boolean | undefined;
  loading?: boolean | undefined;
  feedback?: ButtonFeedback | undefined;
  onClick?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  cue?: UiCueChoice | undefined;
};

export const MUTATION_FEEDBACK_ICONS = {
  success: CircleCheckIcon,
  error: XIcon,
} as const satisfies Record<'success' | 'error', IconComponent>;

export function buttonPhase(input: ButtonRenderInput): ButtonFeedback {
  if (input.feedback !== undefined) return input.feedback;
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
  | 'disabled-ghost'
  | 'feedback-success'
  | 'feedback-error';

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

export function buttonFaceName(input: ButtonRenderInput): ButtonFaceName {
  const phase = buttonPhase(input);
  if (phase === 'success') return 'feedback-success';
  if (phase === 'error') return 'feedback-error';
  const variant = input.variant ?? 'solid';
  const intent = input.intent ?? 'primary';
  const disabled = input.disabled ?? false;
  const outlined =
    variant === 'outline' || (variant === 'solid' && intent === 'neutral');
  if (disabled && outlined) return 'disabled-outline';
  if (disabled && variant === 'ghost') return 'disabled-ghost';
  if (disabled) return 'disabled';
  if (input.locked === true) return 'locked';
  if (variant === 'outline') return OUTLINE_FACE[intent];
  if (variant === 'ghost') return GHOST_FACE[intent];
  return SOLID_FACE[intent];
}

export type ButtonInteraction = {
  phase: ButtonFeedback;
  face: ButtonFaceName;
  nonInteractive: boolean;
  handleClick: (() => void) | undefined;
  pressCue: UiCueChoice;
};

export function buttonInteraction(input: ButtonRenderInput): ButtonInteraction {
  const phase = buttonPhase(input);
  const nonInteractive =
    (input.disabled ?? false) || phase === 'loading' || phase === 'success';
  const handleClick =
    phase === 'error' ? (input.onRetry ?? input.onClick) : input.onClick;
  return {
    phase,
    face: buttonFaceName(input),
    nonInteractive,
    handleClick,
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
  if (input.cue !== 'none' && buttonPhase(input) === 'error') return 'retry';
  if (input.locked === true) return 'warning';
  if (input.cue !== undefined) return input.cue;
  const intent = input.intent ?? 'primary';
  if (input.variant === 'ghost' && intent !== 'danger') return 'press';
  return PRESS_CUE[intent];
}
