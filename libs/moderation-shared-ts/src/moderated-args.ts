import {
  type ModeratedTextRule,
  registerModeratedText,
} from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import type { ContentKind } from './policy';

const RULES: Readonly<Record<ContentKind, Omit<ModeratedTextRule, 'kind'>>> = {
  username: {
    code: 'USERNAME_BLOCKED',
    message: 'That username is not allowed.',
  },
  spaceTitle: {
    code: 'SPACE_TITLE_NOT_ALLOWED',
    message: 'That space name is not allowed.',
  },
  puzzleTitle: {
    code: 'PUZZLE_TITLE_NOT_ALLOWED',
    message: 'That title is not allowed.',
  },
  puzzleDescription: {
    code: 'PUZZLE_DESCRIPTION_NOT_ALLOWED',
    message: 'That description is not allowed.',
  },
  placeName: {
    code: 'PLACE_NAME_NOT_ALLOWED',
    message: 'That place name is not allowed.',
  },
};

export type ModeratedSchema = z.ZodType<
  string,
  string,
  z.core.$ZodStringInternals<string>
>;

export function userTextArg(
  kind: ContentKind,
  schema: z.ZodString = z.string()
): ModeratedSchema {
  const declared = schema.clone();
  registerModeratedText(declared, { kind, ...RULES[kind] });
  return declared;
}
