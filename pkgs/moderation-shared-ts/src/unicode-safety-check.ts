import type { ModerationAction, StaticModerationCheck } from './check';
import { defineStaticCheck } from './check';

const BIDI_CONTROLS = /[‪-‮⁦-⁩]/u;
const INVISIBLES = /[​-‍⁠­﻿᠎]/u;
const CONTROLS = /\p{Cc}/u;
const MARK_STACK = /\p{M}{3,}/u;

export function unicodeSafetyCheck(options: {
  readonly id: string;
  readonly version: number;
  readonly action?: ModerationAction | undefined;
}): StaticModerationCheck {
  return defineStaticCheck({
    id: options.id,
    version: options.version,
    action: options.action,
    inspect(text) {
      if (BIDI_CONTROLS.test(text)) return { code: 'bidi_control' };
      if (INVISIBLES.test(text)) return { code: 'invisible_character' };
      if (CONTROLS.test(text)) return { code: 'control_character' };
      if (MARK_STACK.test(text.normalize('NFD'))) return { code: 'mark_stack' };
      return null;
    },
  });
}
