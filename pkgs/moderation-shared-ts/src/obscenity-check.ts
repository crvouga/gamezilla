import {
  englishDataset,
  englishRecommendedTransformers,
  RegExpMatcher,
  TextCensor,
} from 'obscenity';

import type { ModerationAction, StaticModerationCheck } from './check';
import { defineStaticCheck } from './check';

function createEnglishMatcherGetter(): () => RegExpMatcher {
  let matcher: RegExpMatcher | null = null;
  return () => {
    matcher ??= new RegExpMatcher({
      ...englishDataset.build(),
      ...englishRecommendedTransformers,
    });
    return matcher;
  };
}

const englishMatcher = createEnglishMatcherGetter();

export function obscenityCheck(options: {
  readonly id: string;
  readonly version: number;
  readonly action?: ModerationAction | undefined;
}): StaticModerationCheck {
  const hit = { code: 'profanity' } as const;
  return defineStaticCheck({
    id: options.id,
    version: options.version,
    action: options.action,
    inspect: (text) => (englishMatcher().hasMatch(text) ? hit : null),
  });
}

const censor = new TextCensor();

export function censorObscenity(text: string): string {
  const matches = englishMatcher().getAllMatches(text, true);
  return matches.length === 0 ? text : censor.applyTo(text, matches);
}
