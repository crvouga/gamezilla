import { validateNumberlinkDefinition } from './numberlink-definition';
import {
  createSearch,
  type Search,
  searchPairs,
} from './numberlink-solver-search';
import type { NumberlinkIssue, NumberlinkState } from './numberlink-types';

type NumberlinkSolveUniqueness = 'unique' | 'multiple' | 'unknown';

export type NumberlinkSolveResult =
  | { readonly status: 'invalid'; readonly issues: readonly NumberlinkIssue[] }
  | { readonly status: 'unsolvable' | 'inconclusive'; readonly nodes: number }
  | {
      readonly status: 'solved';
      readonly solution: NumberlinkState;
      readonly uniqueness: NumberlinkSolveUniqueness;
      readonly nodes: number;
    };

export type NumberlinkSolveOptions = {
  readonly maxNodes?: number;
  readonly checkUniqueness?: boolean;
};

const DEFAULT_MAX_NODES = 50_000;

function nodeBudget(maxNodes: number | undefined): number {
  const budget = maxNodes ?? DEFAULT_MAX_NODES;
  if (!Number.isSafeInteger(budget) || budget < 1)
    throw new Error('Numberlink maxNodes must be a positive safe integer');
  return budget;
}

function uniquenessOf(
  search: Search,
  checkUniqueness: boolean
): NumberlinkSolveUniqueness {
  if (search.solutions.length > 1) return 'multiple';
  return checkUniqueness && !search.exhausted ? 'unique' : 'unknown';
}

export function solveNumberlink(
  input: unknown,
  options: NumberlinkSolveOptions = {}
): NumberlinkSolveResult {
  const checked = validateNumberlinkDefinition(input);
  if (!checked.valid) return { status: 'invalid', issues: checked.issues };
  const checkUniqueness = options.checkUniqueness === true;
  const search = createSearch(
    checked.value,
    nodeBudget(options.maxNodes),
    checkUniqueness ? 2 : 1
  );
  searchPairs(search, []);
  const solution = search.solutions[0];
  if (solution === undefined)
    return {
      status: search.exhausted ? 'inconclusive' : 'unsolvable',
      nodes: search.nodes,
    };
  return {
    status: 'solved',
    solution,
    uniqueness: uniquenessOf(search, checkUniqueness),
    nodes: search.nodes,
  };
}
