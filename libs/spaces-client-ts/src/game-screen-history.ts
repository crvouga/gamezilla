import { GAME_HOME_SCREEN } from '@libs/spaces-shared-ts/games';
import { SpaceVisit } from './space-visit';

export class GameScreenHistory {
  private readonly spaces = new Map<string, SpaceVisit>();

  private space(space: string): SpaceVisit {
    let visit = this.spaces.get(space);
    if (visit === undefined) {
      visit = new SpaceVisit();
      this.spaces.set(space, visit);
    }
    return visit;
  }

  visit(space: string, game: string, screen: string): void {
    const visit = this.space(space);
    visit.enter(game, screen);
    const earlier = visit.screens.indexOf(screen);
    if (visit.screens.at(-1) === screen) return;
    if (earlier >= 0) visit.screens.splice(earlier, 1);
    visit.screens.push(screen);
  }

  back(space: string, game: string, screen: string): string {
    const visit = this.spaces.get(space);
    if (visit?.game !== game) return GAME_HOME_SCREEN;
    if (visit.screens.at(-1) === screen) visit.screens.pop();
    return visit.screens.at(-1) ?? GAME_HOME_SCREEN;
  }

  shows(space: string, id: string, over: boolean): boolean {
    return this.space(space).shows(id, over);
  }

  resume(space: string, id: string): void {
    this.space(space).resume(id);
  }

  spent(space: string): Map<string, number> {
    return this.space(space).spent;
  }

  forget(space: string): void {
    const closed = new SpaceVisit();
    closed.moved = true;
    this.spaces.set(space, closed);
  }
}
