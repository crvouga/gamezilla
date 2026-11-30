import { untrack } from 'solid-js';

export function untrackedStory<Context, Result>(
  story: (context: Context) => Result
): (context: Context) => Result {
  return (context) => untrack(() => story(context));
}
