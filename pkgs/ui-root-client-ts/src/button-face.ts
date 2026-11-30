/**
 * Pure face resolution shared by `Button` and `FloatingActionButton`.
 *
 * `intent` chooses the color role; `variant` chooses how much weight the
 * color carries; the mutation `feedback` phase overrides both while a
 * success / error face is showing. The result is a `data-face` name: every
 * color, border, hover / press tint and disabled tone for it lives in
 * `skin.css`, so a face never recomputes on a scheme switch.
 */

import type { IconComponent } from './create-icon/index';
import { CircleCheckIcon, XIcon } from './icons';

/**
 * `primary` the one main action of a view; `reward` (amber) rewards, joining
 * and claiming; `neutral` the secondary key; `danger` destructive actions.
 */
export type ButtonIntent = 'primary' | 'reward' | 'danger' | 'neutral';
/**
 * `paper` is the key printed on a paper bar (`AppBar`, `SpaceBar`): a cream
 * face on a 2px lip; `danger` washes it with coral.
 */
export type ButtonVariant = 'solid' | 'outline' | 'ghost' | 'paper';
export type ButtonFeedback = 'idle' | 'loading' | 'success' | 'error';

export type ButtonRenderInput = {
  intent?: ButtonIntent | undefined;
  variant?: ButtonVariant | undefined;
  /** Waits on an earlier step: the muted `locked` face, still pressable. */
  locked?: boolean | undefined;
  disabled?: boolean | undefined;
  loading?: boolean | undefined;
  feedback?: ButtonFeedback | undefined;
  onClick?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
};

export const MUTATION_FEEDBACK_ICONS = {
  success: CircleCheckIcon,
  error: XIcon,
} as const satisfies Record<'success' | 'error', IconComponent>;

export function buttonPhase(input: ButtonRenderInput): ButtonFeedback {
  if (input.feedback !== undefined) return input.feedback;
  return input.loading === true ? 'loading' : 'idle';
}

/** CSS `data-face` value. Paint lives in `skin.css`, not inline styles. */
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
  | 'neutral-paper'
  | 'danger-paper'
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
  // Loading keeps its intent face (the spinner sits on the same fill); the
  // control is still inert and `aria-busy`. Only `disabled` greys it out.
  const disabled = input.disabled ?? false;
  // Secondary actions retain a quiet outline while unavailable.
  const outlined =
    variant === 'outline' || (variant === 'solid' && intent === 'neutral');
  if (disabled && outlined) return 'disabled-outline';
  if (disabled && (variant === 'ghost' || variant === 'paper'))
    return 'disabled-ghost';
  if (disabled) return 'disabled';
  if (input.locked === true) return 'locked';
  if (variant === 'outline') return OUTLINE_FACE[intent];
  if (variant === 'ghost') return GHOST_FACE[intent];
  if (variant === 'paper')
    return intent === 'danger' ? 'danger-paper' : 'neutral-paper';
  return SOLID_FACE[intent];
}

export type ButtonInteraction = {
  phase: ButtonFeedback;
  face: ButtonFaceName;
  nonInteractive: boolean;
  handleClick: (() => void) | undefined;
};

/** Phase, hit testing, and the CSS face. No color lookup. */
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
  };
}
