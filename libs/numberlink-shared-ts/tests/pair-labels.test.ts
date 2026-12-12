import { expect, test } from 'bun:test';
import {
  numberlinkDefinitionSchema,
  numberlinkDraftSchema,
} from '@libs/numberlink-shared-ts/numberlink-definition';

const labelled = (label: string) => ({
  width: 2,
  height: 2,
  walls: [],
  pairs: [{ label, a: 0, b: 1 }],
});

test('a pair is labelled with a number, so a board cannot spell words', () => {
  const labelOf = numberlinkDefinitionSchema.shape.pairs.element.shape.label;
  const draftOf = numberlinkDraftSchema.shape.pairs.element.shape.label;
  expect(labelOf.safeParse('12').success).toBe(true);
  expect(draftOf.safeParse('').success).toBe(true);
  for (const word of ['A', 'ass', '1a']) {
    expect(labelOf.safeParse(word).success).toBe(false);
    expect(draftOf.safeParse(word).success).toBe(false);
  }
  expect(numberlinkDefinitionSchema.safeParse(labelled('ass')).success).toBe(
    false
  );
});
