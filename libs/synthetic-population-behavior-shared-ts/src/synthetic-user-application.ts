import type { ApplicationEvent } from '@libs/synthetic-population-shared-ts/application-events';
import {
  type BEHAVIOR_EVENTS,
  behaviorStatechart,
} from '@libs/synthetic-population-shared-ts/behavior-statechart';
import {
  type Activity,
  activitySchema,
} from '@libs/synthetic-population-shared-ts/config';
import {
  chooseActivity,
  type Decision,
  type OpponentDemand,
  type PolicyInputs,
} from '@libs/synthetic-population-shared-ts/decision-policy';
import type { Persona } from '@libs/synthetic-population-shared-ts/persona';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { GameAutomation } from '@pkgs/turn-game-shared-ts/game-automation';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import { createActor } from 'xstate';
import { logOutThroughUi } from './application-actions';
import {
  isMatchParticipant,
  openSpaces,
  unanswered,
} from './application-navigation';
import { ContinuousInputPlayer } from './continuous-input-player';
import {
  findOpponentFor,
  gameForPosition,
  openMultiplayer,
  reachSearchHub,
} from './game-automation';
import { MovePacing } from './move-pacing';
import {
  type OpponentStreak,
  streakAfterGame,
  wantsRematch,
} from './rematch-policy';
import { policyInputsFor, type TickContext } from './tick-inputs';

export type PlayingPersona = Pick<
  Persona,
  | 'thinkingTime'
  | 'skillLevel'
  | 'rematchWeight'
  | 'hostingWeight'
  | 'favoriteGames'
>;
const DEFAULT_PERSONA: PlayingPersona = {
  thinkingTime: { minMs: 2_000, maxMs: 8_000 },
  skillLevel: 'intermediate',
  rematchWeight: 0.35,
  hostingWeight: 0.3,
  favoriteGames: [],
};
const STRENGTH = {
  beginner: 'easy',
  casual: 'easy',
  intermediate: 'medium',
  strong: 'hard',
} as const;
export type PlayMemory = {
  readonly previousThinkingMs?: number;
  readonly streak?: OpponentStreak;
};

const MULTIPLAYER_BOARD = Handles.multiplayerBoard;
const SPACE_OPEN_MS = 5_000;

export class SyntheticUserApplication {
  readonly actor = createActor(behaviorStatechart).start();
  private readonly continuous: ContinuousInputPlayer;
  private pendingPosition: string | null = null;
  private submittedAt = 0;
  private idleUntil = 0;
  private restoringGame: boolean;
  private readonly restoreStartedAt: number;
  private decision: { inputs: PolicyInputs; selected: Decision } | null = null;
  private readonly persona: PlayingPersona;
  private readonly pacing: MovePacing;
  private streak: OpponentStreak | null;
  private streakGame: string | null = null;
  private rematchOffered = false;
  private reserved: readonly string[] = [];
  constructor(
    private readonly driver: Driver,
    private readonly ports: {
      games: readonly GameAutomation<Driver>[];
      clock: Clock;
      random: Random;
      username: string;
      restoreGame?: boolean;
      persona?: PlayingPersona;
      memory?: PlayMemory;
      emit: (event: ApplicationEvent) => void;
    }
  ) {
    this.persona = ports.persona ?? DEFAULT_PERSONA;
    this.continuous = new ContinuousInputPlayer(driver, {
      clock: ports.clock,
      random: ports.random,
      strength: STRENGTH[this.persona.skillLevel],
    });
    this.pacing = new MovePacing(
      this.persona.thinkingTime,
      ports.random,
      ports.memory?.previousThinkingMs ?? null
    );
    this.streak = ports.memory?.streak ?? null;
    this.restoringGame = ports.restoreGame ?? false;
    this.restoreStartedAt = ports.clock.now();
  }
  authenticated(): void {
    this.transition({ type: 'START' });
    this.transition({ type: 'AUTHENTICATED' });
    this.event('Authenticated');
    if (this.restoringGame) this.transition({ type: 'RECOVER' });
  }
  private transition(event: { type: (typeof BEHAVIOR_EVENTS)[number] }): void {
    const from = JSON.stringify(this.actor.getSnapshot().value);
    this.actor.send(event);
    const to = JSON.stringify(this.actor.getSnapshot().value);
    if (from !== to) this.event('StateTransition', event.type, { from, to });
  }
  activity(): Activity {
    const value = this.actor.getSnapshot().value;
    return activitySchema.parse(
      typeof value === 'string' ? value : Object.keys(value)[0]
    );
  }
  policyDecision() {
    return this.decision;
  }
  continuousIntervalMs(): number | null {
    return this.continuous.intervalMs();
  }
  private offeredGames(): readonly GameAutomation<Driver>[] {
    return this.ports.games.filter(
      (game) => !this.reserved.includes(game.rules.id)
    );
  }
  nextWakeAt(): number | null {
    return this.pacing.wakeAt();
  }
  opponentStreak(): OpponentStreak | null {
    return this.streak;
  }
  reconciled(): boolean {
    return !this.restoringGame;
  }
  private event(
    name: ApplicationEvent['name'],
    action: string | null = null,
    context: ApplicationEvent['context'] = {}
  ): void {
    this.ports.emit({ name, action, context, activity: this.activity() });
  }
  async tick(context: TickContext): Promise<boolean> {
    const waiting = context.waitingOpponents ?? [];
    this.reserved = context.reservedGames ?? [];
    const preferred = [
      ...waiting.map((demand) => demand.gameId),
      ...this.persona.favoriteGames,
    ];
    await this.openGames(preferred);
    if (await this.playCurrentGame()) return true;
    if (this.restoringGame) {
      await this.rejoinRestoredGame();
      return true;
    }
    if (await this.hostOwnSpace(waiting, preferred)) return true;
    const inputs = await policyInputsFor(
      this.driver,
      this.persona.hostingWeight,
      context,
      waiting
    );
    const draws: number[] = [];
    const selected = chooseActivity(inputs, () => {
      const draw = this.ports.random();
      draws.push(draw);
      return draw;
    });
    this.decision = { inputs, selected };
    return this.applyDecision(inputs, selected, draws, preferred);
  }
  private async hostOwnSpace(
    waiting: readonly OpponentDemand[],
    preferred: readonly string[]
  ): Promise<boolean> {
    const ownSpace = Handles.spaceCard(this.ports.username);
    if (!(await this.driver.get(Handles.spaceCreate).isVisible())) return false;
    if (!(await this.driver.get(ownSpace).isVisible())) return false;
    await this.driver.get(ownSpace).tap();
    await this.openGames(preferred);
    this.transition({ type: 'HOST' });
    this.event('SessionRestored', ownSpace);
    return waiting.length === 0;
  }
  private openGames(preferred: readonly string[]): Promise<void> {
    return openMultiplayer(
      this.driver,
      this.offeredGames(),
      this.ports.random,
      preferred
    );
  }
  private async applyDecision(
    inputs: PolicyInputs,
    selected: Decision,
    draws: readonly number[],
    preferred: readonly string[]
  ): Promise<boolean> {
    if (selected.activity === 'loggingOut') {
      this.transition({ type: 'LOG_OUT' });
      await logOutThroughUi(this.driver);
      this.transition({ type: 'STOP' });
      this.event('LoggedOut');
      return false;
    }
    if (inputs.hasQueueEntry && selected.game === undefined) {
      this.transition({ type: 'WAIT' });
      return true;
    }
    if (selected.game === undefined && this.ports.clock.now() < this.idleUntil)
      return true;
    this.event('DecisionSelected', selected.activity, {
      availableSpaces: inputs.availableSpaces.length,
      elapsedMs: inputs.sessionElapsedMs,
      hostingWeight: inputs.hostingWeight,
      targetControlId: selected.targetControlId,
      replay: JSON.stringify({ ...inputs, draws, selected }),
    });
    await this.act(selected, preferred);
    return true;
  }
  private async rejoinRestoredGame(): Promise<void> {
    if (await this.driver.get(Handles.spaceJoin).isVisible()) {
      await this.driver.get(Handles.spaceJoin).tap();
      await this.driver.get(Handles.spaceJoin).wait('hidden');
    }
    if (this.ports.clock.now() - this.restoreStartedAt > 30_000)
      throw new Error(
        'The ongoing game could not be reconciled through the app'
      );
  }
  private async act(
    decision: Decision,
    preferred: readonly string[]
  ): Promise<void> {
    if (await this.tryRematch(decision)) return;
    if (decision.game !== undefined) {
      if (await this.answer(decision.game)) return;
      const said = unanswered(decision.game);
      this.event(said.name, said.action, said.context);
    }
    if (await this.joinListedSpace(preferred)) return;
    await this.openGames(preferred);
    if (await this.enterSearchHub(decision)) return;
    if (await this.joinTargetControl(decision)) return;
    if (await this.createSpaceFor(decision)) return;
    const opened = await openSpaces(this.driver, decision);
    this.transition({ type: 'BROWSE' });
    this.event(opened.name, opened.action, opened.context);
    this.idleUntil = this.ports.clock.now() + 15_000;
  }
  private async joinListedSpace(
    preferred: readonly string[]
  ): Promise<boolean> {
    if (!(await this.driver.get(Handles.spaceJoin).isVisible())) return false;
    await this.driver.get(Handles.spaceJoin).tap();
    await this.driver.get(Handles.spaceJoin).wait('hidden');
    this.transition({ type: 'JOIN' });
    this.event('JoinedSpace', Handles.spaceJoin);
    await this.openGames(preferred);
    return true;
  }
  private async enterSearchHub(decision: Decision): Promise<boolean> {
    const reachable =
      this.reserved.length === 0 &&
      decision.activity !== 'browsing' &&
      (await reachSearchHub(this.driver));
    if (!reachable) return false;
    this.transition({ type: 'READY' });
    await this.driver.get('multiplayer-find').tap();
    this.transition({ type: 'WAIT' });
    this.event('EnteredMatchmaking', 'multiplayer-find');
    return true;
  }
  private async joinTargetControl(decision: Decision): Promise<boolean> {
    const target = decision.targetControlId;
    if (target === null || !(await this.driver.get(target).isVisible()))
      return false;
    await this.driver.get(target).tap();
    this.transition({ type: 'JOIN' });
    return true;
  }
  private async createSpaceFor(decision: Decision): Promise<boolean> {
    if (!(await this.driver.get(Handles.spaceCreate).isVisible())) return false;
    if (decision.activity !== 'hosting' && decision.activity !== 'matchmaking')
      return false;
    await this.driver.get(Handles.spaceCreate).tap();
    this.transition({ type: 'HOST' });
    this.event('CreatedSpace', Handles.spaceCreate);
    return true;
  }
  private async tryRematch(decision: Decision): Promise<boolean> {
    if (this.activity() !== 'postGame') return false;
    if (await this.answerRematch()) return true;
    const offer = this.driver.get('multiplayer-offer-rematch');
    if (
      decision.game === undefined &&
      !this.rematchOffered &&
      (await offer.isVisible()) &&
      wantsRematch(this.streak, this.persona.rematchWeight, this.ports.random())
    ) {
      this.rematchOffered = true;
      await offer.tap();
      this.event('RematchRequested', 'multiplayer-offer-rematch');
      this.idleUntil = this.ports.clock.now() + 15_000;
      return true;
    }
    if (
      decision.activity === 'matchmaking' &&
      !(await this.finishedGameReserved()) &&
      (await this.driver.get('multiplayer-new-opponent').isVisible())
    ) {
      await this.driver.get('multiplayer-new-opponent').tap();
      this.transition({ type: 'WAIT' });
      this.event('EnteredMatchmaking', 'multiplayer-new-opponent');
      return true;
    }
    return false;
  }
  private async answer(demand: OpponentDemand): Promise<boolean> {
    if (!(await this.stopWaiting())) return false;
    if (
      !(await findOpponentFor(this.driver, demand)) &&
      !(
        (await this.openOwnSpace(demand)) &&
        (await findOpponentFor(this.driver, demand))
      )
    )
      return false;
    this.idleUntil = 0;
    this.transition({ type: 'WAIT' });
    this.event('EnteredMatchmaking', 'multiplayer-find', {
      game: demand.gameId,
    });
    return true;
  }
  private async openOwnSpace(demand: OpponentDemand): Promise<boolean> {
    const own = this.driver.get(Handles.spaceCard(this.ports.username));
    const create = this.driver.get(Handles.spaceCreate);
    if (await own.isVisible()) await own.tap();
    else if (await create.isVisible()) {
      await create.tap();
      this.event('CreatedSpace', Handles.spaceCreate);
    } else return false;
    this.transition({ type: 'HOST' });
    try {
      await this.driver
        .get(Handles.gameMenu(demand.gameId))
        .wait('visible', { timeoutMs: SPACE_OPEN_MS });
      return true;
    } catch {
      return false;
    }
  }
  private async stopWaiting(): Promise<boolean> {
    const waiting = this.driver.get('multiplayer-waiting');
    if (!(await waiting.isVisible())) return true;
    const stop = this.driver.get('multiplayer-stop');
    if (!(await stop.isVisible())) return false;
    await stop.tap();
    await waiting.wait('hidden');
    this.transition({ type: 'BROWSE' });
    this.event('StoppedMatchmaking', 'multiplayer-stop');
    return true;
  }
  private async finishedGameReserved(): Promise<boolean> {
    const position = await this.driver
      .get('multiplayer-game')
      .attribute('data-fen');
    if (position === null) return false;
    return this.reserved.includes(
      gameForPosition(this.ports.games, position).rules.id
    );
  }
  async answerRematch(): Promise<boolean> {
    if (!(await this.driver.get('multiplayer-accept-rematch').isVisible()))
      return false;
    const accept = wantsRematch(
      this.streak,
      this.persona.rematchWeight,
      this.ports.random()
    );
    const id = accept
      ? 'multiplayer-accept-rematch'
      : 'multiplayer-decline-rematch';
    await this.driver.get(id).tap();
    this.event('RematchRequested', id, { accepted: accept });
    return true;
  }
  async continueCurrentGame(): Promise<void> {
    await this.playCurrentGame();
  }
  private async playCurrentGame(): Promise<boolean> {
    if (
      !(await this.driver.get('multiplayer-game').isVisible()) ||
      !(await isMatchParticipant(this.driver))
    ) {
      this.continuous.suspend();
      return false;
    }
    const game = this.driver.get('multiplayer-game');
    const position = await game.attribute('data-fen');
    if (position === null)
      throw new Error('The game position is unavailable in the app');
    const automation = gameForPosition(this.ports.games, position);
    if (!(await this.driver.get(MULTIPLAYER_BOARD).isVisible()))
      await this.driver.get(MULTIPLAYER_BOARD).wait('visible');
    this.restoringGame = false;
    if ((await game.attribute('data-outcome')) !== 'ongoing') {
      this.continuous.suspend();
      if (this.activity() !== 'postGame') {
        if (this.activity() !== 'playing') this.transition({ type: 'MATCH' });
        this.transition({ type: 'COMPLETE' });
        this.event('GameCompleted');
      }
      return false;
    }
    if (this.activity() !== 'playing') {
      this.transition({ type: 'MATCH' });
      this.event('GameStarted');
    }
    await this.recordOpponent(await game.attribute('data-game-id'));
    const enabled = (await game.attribute('data-can-move')) === 'true';
    await this.continuous.update(automation.continuous, enabled);
    if (automation.turns !== undefined) await this.takeTurn(position, enabled);
    return true;
  }
  private async takeTurn(position: string, enabled: boolean): Promise<void> {
    if (this.pendingPosition !== null && position !== this.pendingPosition) {
      this.pendingPosition = null;
      this.transition({ type: 'ACKNOWLEDGED' });
    }
    if (!enabled) {
      this.pacing.idle();
      return;
    }
    if (this.pendingPosition === null) {
      if (this.pacing.ready(position, this.ports.clock.now()))
        await this.move(position);
    } else if (this.ports.clock.now() - this.submittedAt > 5_000)
      throw new Error(
        'Move acknowledgement requires authoritative reconciliation'
      );
  }
  private async move(position: string): Promise<void> {
    const automation = gameForPosition(this.ports.games, position).turns;
    if (automation === undefined) return;
    const action = automation.choose(
      position,
      this.ports.random,
      null,
      STRENGTH[this.persona.skillLevel]
    );
    if (action === null) return;
    if (!automation.rules.legal(position).includes(action))
      throw new Error('The automated participant suggested an illegal action');
    this.transition({ type: 'TURN' });
    this.pendingPosition = position;
    this.submittedAt = this.ports.clock.now();
    await automation.perform(this.driver, MULTIPLAYER_BOARD, action);
    this.transition({ type: 'MOVE' });
    this.pacing.moved();
    this.event('MoveSubmitted', action, {
      position,
      game: automation.rules.id,
    });
  }
  private async recordOpponent(gameId: string | null): Promise<void> {
    if (gameId === null || gameId === this.streakGame) return;
    const seat = this.driver.get('multiplayer-seat-far');
    if (!(await seat.isVisible())) return;
    const opponent = await seat.attribute('data-profile-id');
    if (opponent === null) return;
    this.streakGame = gameId;
    this.rematchOffered = false;
    this.streak = streakAfterGame(this.streak, opponent);
  }
  close(): void {
    this.continuous.suspend();
    this.actor.stop();
  }
}
