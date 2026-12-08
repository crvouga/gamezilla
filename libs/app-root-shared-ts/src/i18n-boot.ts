import { i18n } from '@lingui/core';

type InlineCompiledToken =
  | string
  | [string]
  | [string, 'plural', Record<string, InlineCompiledMessage>];
type InlineCompiledMessage = InlineCompiledToken[];

function findMatchingBrace(input: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < input.length; i++) {
    const ch = input[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function pushLiteral(
  tokens: InlineCompiledToken[],
  text: string,
  splitHash: boolean
): void {
  if (text.length === 0) return;
  if (!splitHash || !text.includes('#')) {
    tokens.push(text);
    return;
  }
  for (const part of text.split(/(#)/)) {
    if (part.length > 0) tokens.push(part);
  }
}

function compileSimpleMessage(
  input: string,
  splitHash: boolean
): InlineCompiledMessage {
  const tokens: InlineCompiledToken[] = [];
  let cursor = 0;
  for (let step = 0; step < input.length && cursor < input.length; step++) {
    const open = input.indexOf('{', cursor);
    if (open === -1) {
      pushLiteral(tokens, input.slice(cursor), splitHash);
      break;
    }
    pushLiteral(tokens, input.slice(cursor, open), splitHash);
    const close = findMatchingBrace(input, open);
    if (close === -1) {
      pushLiteral(tokens, input.slice(open), splitHash);
      break;
    }
    tokens.push([input.slice(open + 1, close).trim()]);
    cursor = close + 1;
  }
  return tokens;
}

function parsePluralCases(
  casesBody: string
): Record<string, InlineCompiledMessage> {
  const cases: Record<string, InlineCompiledMessage> = {};
  let pos = 0;
  for (
    let step = 0;
    step < casesBody.length && pos < casesBody.length;
    step++
  ) {
    const caseOpen = casesBody.indexOf('{', pos);
    if (caseOpen === -1) break;
    const key = casesBody.slice(pos, caseOpen).trim();
    const caseClose = findMatchingBrace(casesBody, caseOpen);
    if (caseClose === -1) break;
    const rawCase = casesBody.slice(caseOpen + 1, caseClose);
    cases[key] = compileSimpleMessage(rawCase, true);
    pos = caseClose + 1;
  }
  return cases;
}

function compilePlaceholder(body: string): InlineCompiledToken {
  const comma = body.indexOf(',');
  if (comma === -1) return [body.trim()];
  const name = body.slice(0, comma).trim();
  const rest = body.slice(comma + 1).trim();
  const secondComma = rest.indexOf(',');
  const kind = secondComma === -1 ? rest : rest.slice(0, secondComma).trim();
  if (kind !== 'plural' || secondComma === -1) return [name];
  return [name, 'plural', parsePluralCases(rest.slice(secondComma + 1))];
}

export function compileInlineMessage(input: string): InlineCompiledMessage {
  if (!input.includes('{')) return [input];
  const tokens: InlineCompiledToken[] = [];
  let cursor = 0;
  for (let step = 0; step < input.length && cursor < input.length; step++) {
    const open = input.indexOf('{', cursor);
    if (open === -1) {
      tokens.push(input.slice(cursor));
      break;
    }
    if (open > cursor) tokens.push(input.slice(cursor, open));
    const close = findMatchingBrace(input, open);
    if (close === -1) {
      tokens.push(input.slice(open));
      break;
    }
    tokens.push(compilePlaceholder(input.slice(open + 1, close)));
    cursor = close + 1;
  }
  return tokens;
}

i18n.setMessagesCompiler(compileInlineMessage);
i18n.loadAndActivate({ locale: 'en', messages: {} });

export { i18n };
