// The activations that are open while a PlantUML text is read, which `--` and `return` end. Each
// step takes constant time, amortized, so that the reader stays linear.

export interface Activation {
  /** The participant that is active, by the name messages use. */
  readonly of: string;
  /** Who sent the message that started it; absent for one from outside. */
  readonly caller: string | undefined;
  ended: boolean;
}

export class Activations {
  /** All in the order they were started; ended ones are dropped when they get to the top. */
  private readonly all: Activation[] = [];
  private readonly open = new Map<string, Activation[]>();

  start(of: string, caller: string | undefined): void {
    const activation: Activation = { of, caller, ended: false };
    this.all.push(activation);
    const own = this.open.get(of);
    if (own) own.push(activation);
    else this.open.set(of, [activation]);
  }

  /** Ends the last one of a participant; false when it has none. */
  end(of: string): boolean {
    const activation = this.open.get(of)?.pop();
    if (activation) activation.ended = true;
    return activation !== undefined;
  }

  endAll(of: string): void {
    while (this.end(of));
  }

  /** The one that was started last and is still open. */
  last(): Activation | undefined {
    while (this.all.at(-1)?.ended) this.all.pop();
    return this.all.at(-1);
  }
}
