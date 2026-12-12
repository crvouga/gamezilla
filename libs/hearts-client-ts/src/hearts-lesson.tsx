import { decodeHearts } from '@libs/hearts-shared-ts/hearts-position';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import {
  type GameLesson,
  practiceBoard,
  turnLessonSequence,
  turnLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

const HeartsBoard = deferredComponent(
  () => import('./hearts-board'),
  'HeartsBoard'
);

function remaining(hand: readonly string[]) {
  return (position: string) =>
    hand
      .filter(
        (card) =>
          !decodeHearts(position)?.plays.some((played) => played === card)
      )
      .join('');
}
const south = [
  '2C',
  '7C',
  'KC',
  '2D',
  '3D',
  '7D',
  '9D',
  'AS',
  'QS',
  '4S',
  '3H',
  '8H',
  'QH',
];
const west = [
  '4C',
  '6C',
  'AC',
  '4D',
  '5D',
  'JD',
  'KD',
  '2S',
  '8S',
  'TS',
  '5H',
  '9H',
  'AH',
];
const southDuck = ['2C', '7C', 'AD', '3D', '9D', '4S', '3H', '8H'];
const southVoidDiamonds = ['2C', '7C', 'AS', 'QS', '4S', '3H', '8H', 'QH'];
const northAvoidHearts = ['KC', 'AD', '4D', '8S', '2S', '7H'];
const westDuckHearts = ['4C', '6C', '5D', '2S', 'AH', '5H'];

const trickOne = ['pass:white', '2C', '4C', 'KC', 'AC'] as const;

export const heartsLesson: GameLesson = [
  turnLessonStep(
    heartsRules,
    practiceBoard(HeartsBoard, { hand: remaining(south) }),
    {
      before: ['pass:white'],
      action: '2C',
      id: 'lead-the-trick',
      objective: () => t`Start a hand with the opening lead.`,
      title: () => t`Lead the trick`,
      explanation: () =>
        t`In Hearts, whoever holds the two of clubs always plays it to open the first trick. Points are bad in Hearts—your goal is to finish with the lowest score.`,
      prompt: () =>
        t`After the pass, the two of clubs leads the first trick. Play it from your hand.`,
      success: () =>
        t`Clubs led the trick. The next player must follow clubs if they have one.`,
    }
  ),
  turnLessonStep(
    heartsRules,
    practiceBoard(HeartsBoard, { side: 'black', hand: remaining(west) }),
    {
      before: ['pass:white', '2C'],
      action: '4C',
      id: 'follow-suit',
      objective: () => t`Choose a legal card when another player leads.`,
      title: () => t`Follow suit`,
      explanation: () =>
        t`You must play a card of the led suit whenever you have one, and the highest card of that suit wins the trick and leads next.`,
      prompt: () =>
        t`Try the next seat. Follow suit with your lowest club, the four of clubs.`,
      success: () =>
        t`The highest club takes this trick. In Hearts you try to avoid hearts and the queen of spades.`,
    }
  ),
  turnLessonStep(
    heartsRules,
    practiceBoard(HeartsBoard, { hand: remaining(southDuck) }),
    {
      before: [...trickOne, 'KD'],
      action: '3D',
      id: 'duck-under-a-high-card',
      objective: () =>
        t`Play a lower card to let another player win the trick.`,
      title: () => t`Duck under a high card`,
      explanation: () =>
        t`Playing a card lower than the current winning card lets you duck the trick, keeping yourself out of the lead and away from penalty points.`,
      prompt: () =>
        t`East led the king of diamonds. Play the three of diamonds to duck safely underneath it.`,
      mistakePrompt: (card) =>
        card === 'AD'
          ? t`Try again. The ace of diamonds wins the trick. Play the three of diamonds to stay low.`
          : null,
      success: () =>
        t`Ducking keeps you out of the lead and helps avoid taking penalty points.`,
    }
  ),
  turnLessonStep(
    heartsRules,
    practiceBoard(HeartsBoard, { hand: remaining(southVoidDiamonds) }),
    {
      before: [...trickOne, 'AD'],
      action: 'QS',
      id: 'dump-the-queen',
      objective: () =>
        t`Discard the queen of spades when void in the led suit.`,
      title: () => t`Dump the queen`,
      explanation: () =>
        t`When you hold no cards in the led suit, you may discard any card—an ideal moment to unload high penalty cards like the queen of spades onto whoever wins the trick.`,
      prompt: () =>
        t`You have no diamonds, so you may play any card. Discard the queen of spades onto East’s ace.`,
      success: () =>
        t`In classic Hearts the queen of spades is worth 13 penalty points. Being void in a suit lets you pass danger onto someone else.`,
    }
  ),
  turnLessonStep(
    heartsRules,
    practiceBoard(HeartsBoard, {
      side: 'red',
      hand: remaining(northAvoidHearts),
    }),
    {
      before: [...trickOne, '6D', 'KD', 'QH'],
      action: '4D',
      id: 'avoid-taking-hearts',
      objective: () =>
        t`Follow suit without winning a trick that holds points.`,
      title: () => t`Avoid taking hearts`,
      explanation: () =>
        t`Every heart taken in a trick adds one penalty point to your score. When a heart has already been discarded into the trick, staying under the winning card avoids those points.`,
      challenge: () =>
        t`West discarded a heart into this diamond trick. Follow diamonds without taking the penalty point.`,
      prompt: () =>
        t`Play the four of diamonds to stay under the king instead of winning with the ace.`,
      mistakePrompt: (card) =>
        card === 'AD'
          ? t`Try again. The ace of diamonds wins the trick and gives you that penalty heart. Play a lower diamond.`
          : null,
      success: () =>
        t`Safe! Staying under the king leaves the penalty heart with South.`,
    }
  ),
  turnLessonStep(
    heartsRules,
    practiceBoard(HeartsBoard, {
      side: 'black',
      hand: remaining(westDuckHearts),
    }),
    {
      before: [...trickOne, '6D', 'KD', 'QH', '4D', '9H'],
      action: '5H',
      id: 'duck-a-heart-lead',
      objective: () => t`Stay low after hearts have been broken.`,
      title: () => t`Duck a heart lead`,
      explanation: () =>
        t`Hearts cannot be led until a heart has been discarded on an earlier trick. Once hearts are broken, low hearts let you follow suit safely without winning the trick.`,
      challenge: () =>
        t`Hearts are broken and South led the nine of hearts. Follow suit without taking the trick.`,
      prompt: () =>
        t`Play the five of hearts so you stay under the nine instead of winning with the ace.`,
      mistakePrompt: (card) =>
        card === 'AH'
          ? t`Try again. The ace of hearts takes the trick and every heart in it. Play your lower heart.`
          : null,
      success: () =>
        t`Well played. Once a heart is discarded, hearts are broken and anyone may lead them—keep low hearts ready to duck.`,
    }
  ),
  turnLessonSequence(
    heartsRules,
    practiceBoard(HeartsBoard, {
      hand: remaining([
        '2C',
        '6C',
        '8C',
        'JC',
        'KC',
        '4S',
        '7S',
        'TS',
        'KS',
        '3H',
        '8H',
        'JH',
        'AH',
      ]),
    }),
    {
      id: 'spot-hearts',
      title: () => t`Spot Hearts`,
      objective: () => t`Discard the most points, then duck the next lead.`,
      explanation: () =>
        t`In Spot Hearts, hearts score from 2 to 14 and the queen of spades scores 25. Taking all 129 points gives them to each opponent. The match ends at 500.`,
      before: ['pass:white:spot', '2C', 'AC', '4C', '5C', 'AD', '2H', '3D'],
      prompt: () =>
        t`West is winning with the ace of diamonds. You have no diamonds. Discard your costliest card.`,
      turns: [
        {
          action: 'AH',
          reply: '9H',
          mistakePrompt: () => t`The ace of hearts costs 14. Let West take it.`,
        },
        {
          action: '8H',
          prompt: () =>
            t`West leads the nine of hearts. Play the highest heart that stays under it.`,
          mistakePrompt: (action) =>
            action === '3H'
              ? t`Keep the three for later. You can safely shed more points.`
              : t`The jack would take the lead. Stay below nine.`,
        },
      ],
      success: () =>
        t`You discarded 14 points and played another eight without taking the lead.`,
    }
  ),
];
