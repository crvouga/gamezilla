import {
  type MultiplayerRoster,
  multiplayerPeople,
  multiplayerVotes,
} from './multiplayer-roster';

export type MultiplayerOfferStatus = {
  readonly state: 'none' | 'offer' | 'offered' | 'answer';
  readonly agreed: number;
  readonly total: number;
};

export function multiplayerOfferStatus(args: {
  readonly game: MultiplayerRoster;
  readonly open: boolean;
  readonly actorId: string;
  readonly offerBy: string | null | undefined;
  readonly votes?: string | null | undefined;
}): MultiplayerOfferStatus {
  const people = multiplayerPeople(args.game);
  const total = people.length;
  if (!args.open || !people.includes(args.actorId))
    return { state: 'none', agreed: 0, total };
  const by = args.offerBy ?? '';
  if (!by || !people.includes(by)) return { state: 'offer', agreed: 0, total };
  const agreed =
    total > 2
      ? [...new Set([by, ...multiplayerVotes(args.game, args.votes)])]
      : [by];
  return {
    state: agreed.includes(args.actorId) ? 'offered' : 'answer',
    agreed: agreed.length,
    total,
  };
}
