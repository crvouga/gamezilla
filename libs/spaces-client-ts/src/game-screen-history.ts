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
  }

  shows(space: string, id: string, over: boolean): boolean {
    return this.space(space).shows(id, over);
  }

  showsPuzzle(space: string, id: string, over: boolean): boolean {
    return this.space(space).showsPuzzle(id, over);
  }

  dismiss(space: string, id: string): void {
    this.space(space).dismiss(id);
  }

  spent(space: string): Map<string, number> {
    return this.space(space).spent;
  }

  forget(space: string): void {
    this.spaces.delete(space);
  }
}
