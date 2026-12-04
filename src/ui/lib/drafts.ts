import { applyOperations } from "../../domain/lists";
import type { Operation, Workspace } from "../../domain/contracts";
interface Flight {
  key: string;
  operations: Operation[];
}
export class DraftQueue {
  operations: Operation[] = [];
  flight: Flight | null = null;
  private past: { state: Workspace; operations: Operation[] }[] = [];
  private future: { state: Workspace; operations: Operation[] }[] = [];
  get canUndo() {
    return !this.flight && this.past.length > 0;
  }
  get canRedo() {
    return !this.flight && this.future.length > 0;
  }
  undo() {
    if (!this.canUndo) return;
    this.future.push(
      structuredClone({ state: this.state, operations: this.operations }),
    );
    Object.assign(this, this.past.pop()!);
  }
  redo() {
    if (!this.canRedo) return;
    this.past.push(
      structuredClone({ state: this.state, operations: this.operations }),
    );
    Object.assign(this, this.future.pop()!);
  }

  constructor(public state: Workspace) {
    this.state.notes ??= [];
  }
  get dirty() {
    return this.operations.length > 0;
  }
  stage(operations: Operation[]) {
    for (const operation of operations) {
      if (
        new TextEncoder().encode(
          JSON.stringify({ version: 1, operations: [operation] }),
        ).length > 16384
      )
        throw Error("Change exceeds batch size");
    }
    // Validate before publishing; large local changes still obey API operation limits.
    let next = this.state;
    for (let i = 0; i < operations.length; i += 25)
      next = applyOperations(
        next,
        { id: "local", scopes: ["workspace:write"] },
        { version: 1, operations: operations.slice(i, i + 25) },
      );
    this.past.push(
      structuredClone({ state: this.state, operations: this.operations }),
    );
    while (
      this.past.length > 30 ||
      (this.past.length > 1 && JSON.stringify(this.past).length > 1500000)
    )
      this.past.shift();
    this.future = [];
    this.state = next;
    this.operations.push(...operations);
  }
  next(): Flight | null {
    if (this.flight) return this.flight;
    if (!this.dirty) return null;
    const operations: Operation[] = [];
    for (const op of this.operations.slice(0, 25)) {
      if (
        new TextEncoder().encode(
          JSON.stringify({ version: 1, operations: [...operations, op] }),
        ).length > 16384
      )
        break;
      operations.push(op);
    }
    if (!operations.length) throw Error("Change exceeds batch size");
    this.past = [];
    this.future = [];
    this.flight = { key: crypto.randomUUID(), operations };
    return this.flight;
  }
  acknowledge() {
    if (!this.flight) return;
    this.operations.splice(0, this.flight.operations.length);
    this.flight = null;
    this.past = [];
    this.future = [];
  }
  serialize() {
    return JSON.stringify({
      state: this.state,
      operations: this.operations,
      flight: this.flight,
      past: this.past,
      future: this.future,
    });
  }
  static restore(raw: string) {
    const data = JSON.parse(raw);
    if (!data.state || !Array.isArray(data.operations))
      throw Error("Invalid draft");
    const queue = new DraftQueue(data.state);
    queue.operations = data.operations;
    queue.flight = data.flight;
    queue.past = data.past ?? [];
    queue.future = data.future ?? [];
    return queue;
  }
}
