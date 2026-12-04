import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { GameRules } from '@pkgs/turn-game-shared-ts/game-rules';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import fc from 'fast-check';
import { type GameLaw, law, must } from './game-law-framework';
import {
  cycling,
  draws,
  misspellings,
  picks,
  strangers,
  walk,
} from './game-rules-walks';
import type { TurnHarnessGame } from './harness-game';
import { playedRules, playedRulesOf, scriptedRandom } from './played-rules';

function drawnSetups(
  setup: NonNullable<GameRules['setup']>,
  white: readonly number[],
  black: readonly number[]
) {
  return {
    white: setup.random(cycling(white)),
    black: setup.random(cycling(black)),
  };
}

export function privateSetupLaws(game: TurnHarnessGame): readonly GameLaw[] {
  const rules = game.shared.turnGame.rules;
  const setup = rules.setup;
  if (setup === undefined) return [];
  return [
    law(game, 'every random setup is one complete setup', () =>
      assertProperty(
        `${game.label}: random setups`,
        fc.property(draws, (drawn) => {
          const chosen = setup.random(cycling(drawn));
          must(
            setup.accept(chosen) === chosen,
            `${chosen} is not one complete setup`
          );
        })
      )
    ),
    law(
      game,
      'whatever the setups, every proposal offered resolves to a public action, and nothing else resolves',
      () =>
        assertProperty(
          `${game.label}: resolution`,
          fc.property(
            draws,
            draws,
            picks,
            fc.array(strangers, { maxLength: 6 }),
            (white, black, drawn, sent) => {
              const setups = drawnSetups(setup, white, black);
              const played = walk(playedRules(rules, setups), drawn);
              const legal = rules.legal(played.position);
              for (const proposal of [...sent, ...misspellings(legal)])
                must(
                  legal.includes(proposal) ||
                    setup.resolve(played.position, proposal, setups) === null,
                  `${proposal}, which is not offered, resolved at ${played.position}`
                );
            }
          )
        )
    ),
    law(game, 'no position or label it shows spells out a setup', () =>
      assertProperty(
        `${game.label}: public positions`,
        fc.property(draws, draws, picks, (white, black, drawn) => {
          const setups = drawnSetups(setup, white, black);
          for (const step of walk(playedRules(rules, setups), drawn).steps)
            for (const hidden of [setups.white, setups.black])
              must(
                !step.position.includes(hidden) && !step.label.includes(hidden),
                `${step.position} shows a setup`
              );
        })
      )
    ),
  ];
}

export function dealtHandsLaws(game: TurnHarnessGame): readonly GameLaw[] {
  const rules = game.shared.turnGame.rules;
  const hands = rules.hands;
  if (hands === undefined) return [];
  return [
    law(game, 'every deal shows each side a hand of its own', () =>
      assertProperty(
        `${game.label}: deals`,
        fc.property(draws, (drawn) => {
          const hidden = hands.deal(rules.initial(), scriptedRandom(drawn));
          must(
            hands.deal(rules.initial(), scriptedRandom(drawn)) === hidden,
            'the same draws dealt differently'
          );
          for (const side of gameSides(rules)) hands.hand(hidden, side);
        })
      )
    ),
    law(
      game,
      'every proposal a hand is offered resolves to a public action',
      () => {
        const played = playedRulesOf(game);
        assertProperty(
          `${game.label}: offered proposals`,
          fc.property(picks, (drawn) => {
            const walked = walk(played, drawn);
            for (const proposal of played.legal(walked.position))
              must(
                played.play(
                  walked.position,
                  proposal,
                  walked.history,
                  walked.actions
                ) !== null,
                `the offered ${proposal} was refused at ${walked.position}`
              );
          })
        );
      }
    ),
  ];
}
