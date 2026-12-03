import { applyOperations } from "../../domain/lists";
import type { Operation, Workspace } from "../../domain/contracts";
interface Flight {
  key: string;
  operations: Operation[];
}
export class DraftQueue {
  operations: Operation[] = [];
  flight: Flight | null = null;
  constructor(public state: Workspace) {}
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
    this.flight = { key: crypto.randomUUID(), operations };
    return this.flight;
  }
  acknowledge() {
    if (!this.flight) return;
    this.operations.splice(0, this.flight.operations.length);
    this.flight = null;
  }
  serialize() {
    return JSON.stringify({
      state: this.state,
      operations: this.operations,
      flight: this.flight,
    });
  }
  static restore(raw: string) {
    const data = JSON.parse(raw);
    if (!data.state || !Array.isArray(data.operations))
      throw Error("Invalid draft");
    const queue = new DraftQueue(data.state);
    queue.operations = data.operations;
    queue.flight = data.flight;
    return queue;
  }
}
