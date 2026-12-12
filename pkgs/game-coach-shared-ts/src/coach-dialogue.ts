import {
  createHistory,
  type DialogueQuery,
  recordResponse,
  selectResponse,
  variation,
} from '@pkgs/dialogue-root-shared-ts/response-rules';
import {
  coachScript,
  type ResponseGroup,
} from '@pkgs/tts-root-shared-ts/coach-script';
import { responseRules } from './response-rules';

export function createCoachDialogue() {
  let history = createHistory<ResponseGroup>();
  return (query: DialogueQuery, now: number) => {
    const { rule, reason } = selectResponse(query, responseRules, history, now);
    if (!rule) return { text: null, response: null, reason };
    const { response } = rule;
    const text = variation(
      coachScript[response],
      history.counts[response] ?? 0
    );
    if (!text) return { text: null, response, reason: 'empty response group' };
    history = recordResponse(history, rule, now);
    return { text, response, reason: null };
  };
}
