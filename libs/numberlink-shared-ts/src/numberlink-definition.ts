import { z } from 'zod';
import {
  isNumberlinkNotation,
  parseNumberlinkNotation,
} from './numberlink-notation';
import { definitionOfNotation } from './numberlink-notation-definition';
import { terrainIssues } from './numberlink-terrain';
import {
  accept,
  cellKey,
  inBounds,
  type NumberlinkDefinition,
  type NumberlinkIssue,
  PAIR_COLORS,
  type Validation,
  wasAccepted,
} from './numberlink-types';

const PAIR_LABEL = /^\d{1,3}$/;
const DRAFT_PAIR_LABEL = /^\d{0,3}$/;

const cellSchema = z
  .object({ x: z.number().int(), y: z.number().int() })
  .strict();
const pairSchema = z
  .object({
    id: z.string().min(1).max(64),
    label: z.string().trim().regex(PAIR_LABEL),
    color: z.enum(PAIR_COLORS),
    endpoints: z.tuple([cellSchema, cellSchema]),
  })
  .strict();

export const numberlinkDefinitionSchema = z
  .object({
    format: z.literal(1),
    hex: z.boolean().optional(),
    holes: z.array(cellSchema).max(400).optional(),
    bridges: z.array(cellSchema).max(400).optional(),
    portals: z
      .array(z.tuple([cellSchema, cellSchema]))
      .max(200)
      .optional(),
    walls: z
      .array(z.tuple([cellSchema, cellSchema]))
      .max(1200)
      .optional(),
    width: z.number().int().min(2).max(20),
    height: z.number().int().min(2).max(20),
    coverage: z.enum(['all', 'pairs']),
    pairs: z.array(pairSchema).min(1).max(200),
  })
  .strict();

export const numberlinkDraftSchema = numberlinkDefinitionSchema.extend({
  pairs: z
    .array(pairSchema.extend({ label: z.string().regex(DRAFT_PAIR_LABEL) }))
    .max(200),
});

function decodeNotation(text: string): Validation<NumberlinkDefinition> {
  const notation = parseNumberlinkNotation(text);
  if (!notation.valid) return notation;
  const board = definitionOfNotation(notation.value);
  return board.valid ? validateNumberlinkDefinition(board.value) : board;
}

function draftFromJson(
  text: string
): Validation<NumberlinkDefinition> | undefined {
  try {
    const parsed = numberlinkDraftSchema.safeParse(JSON.parse(text));
    return parsed.success ? { valid: true, value: parsed.data } : undefined;
  } catch {
    return undefined;
  }
}

function invalidDraft(): Validation<NumberlinkDefinition> {
  return {
    valid: false,
    issues: [
      {
        code: 'invalid_draft',
        message:
          'This drawing cannot be read. Open a saved draft to continue editing.',
      },
    ],
  };
}

export function decodeNumberlinkDraft(
  text: string
): Validation<NumberlinkDefinition> {
  if (isNumberlinkNotation(text)) {
    const board = decodeNotation(text);
    if (board.valid) return board;
  }
  return draftFromJson(text) ?? invalidDraft();
}

function endpointIssues(definition: NumberlinkDefinition): NumberlinkIssue[] {
  const issues: NumberlinkIssue[] = [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  const cells = new Set<string>();
  for (const pair of definition.pairs) {
    if (ids.has(pair.id))
      issues.push({
        code: 'duplicate_pair',
        message: 'Each pair needs its own identifier.',
        pairId: pair.id,
      });
    if (labels.has(pair.label))
      issues.push({
        code: 'duplicate_label',
        message: 'Give each pair a different label.',
        pairId: pair.id,
      });
    ids.add(pair.id);
    labels.add(pair.label);
    for (const cell of pair.endpoints) {
      if (!inBounds(definition, cell))
        issues.push({
          code: 'endpoint_outside',
          message: 'Move this endpoint inside the board.',
          cell,
          pairId: pair.id,
        });
      if (cells.has(cellKey(cell)))
        issues.push({
          code: 'duplicate_endpoint',
          message: 'Only one endpoint can occupy a cell.',
          cell,
          pairId: pair.id,
        });
      cells.add(cellKey(cell));
    }
  }
  return issues;
}

export function validateNumberlinkDefinition(
  input: unknown
): Validation<NumberlinkDefinition> {
  if (wasAccepted<NumberlinkDefinition>(input))
    return { valid: true, value: input };
  const parsed = numberlinkDefinitionSchema.safeParse(input);
  if (!parsed.success)
    return {
      valid: false,
      issues: parsed.error.issues.map((issue) => ({
        code: 'invalid_definition',
        message: `${issue.path.join('.')}: ${issue.message}`,
      })),
    };
  const issues = [
    ...endpointIssues(parsed.data),
    ...terrainIssues(parsed.data),
  ];
  return issues.length === 0
    ? { valid: true, value: accept(parsed.data) }
    : { valid: false, issues };
}

export function decodeNumberlinkDefinition(
  text: string
): Validation<NumberlinkDefinition> {
  if (isNumberlinkNotation(text)) return decodeNotation(text);
  try {
    return validateNumberlinkDefinition(JSON.parse(text));
  } catch {
    return {
      valid: false,
      issues: [
        {
          code: 'invalid_json',
          message:
            'This puzzle cannot be read. Open a saved revision or repair its definition.',
        },
      ],
    };
  }
}

export function encodeNumberlinkDefinition(
  definition: NumberlinkDefinition
): string {
  const checked = validateNumberlinkDefinition(definition);
  if (!checked.valid)
    throw new Error('Cannot encode an invalid Numberlink definition');
  return JSON.stringify(checked.value);
}
