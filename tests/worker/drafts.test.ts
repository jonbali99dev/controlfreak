import { expect, it } from "vitest";
import { DraftQueue } from "../../src/ui/lib/drafts";
import { emptyWorkspace } from "../../src/domain/selectors";
it("shows edits immediately, bounds batches, and preserves retry identity", () => {
  const queue = new DraftQueue(emptyWorkspace());
  queue.stage([
    { op: "lists.create", id: "l", data: { title: "Tasks", kind: "todo" } },
  ]);
  for (let i = 0; i < 30; i++)
    queue.stage([
      {
        op: "items.create",
        id: `t${i}`,
        data: { title: `Task ${i}`, listId: "l" },
      },
    ]);
  expect(queue.state.items).toHaveLength(30);
  const first = queue.next();
  expect(first?.operations).toHaveLength(25);
  expect(queue.next()).toEqual(first);
  const recovered = DraftQueue.restore(queue.serialize());
  expect(recovered.next()).toEqual(first);
  recovered.acknowledge();
  expect(recovered.next()?.operations).toHaveLength(6);
  expect(recovered.state.items).toHaveLength(30);
});
it("keeps edits made during push and never consumes failed batches", () => {
  const queue = new DraftQueue(emptyWorkspace());
  queue.stage([
    { op: "lists.create", id: "l", data: { title: "Tasks", kind: "todo" } },
  ]);
  const first = queue.next();
  queue.stage([
    {
      op: "lists.update",
      id: "l",
      expectedRevision: 1,
      data: { title: "Renamed" },
    },
  ]);
  expect(queue.next()).toEqual(first);
  queue.acknowledge();
  expect(queue.next()?.operations[0]).toMatchObject({
    expectedRevision: 1,
    data: { title: "Renamed" },
  });
  queue.acknowledge();
  expect(queue.dirty).toBe(false);
  expect(queue.state.lists[0].title).toBe("Renamed");
});
it("rejects a valid but oversized UTF-8 operation before it can block saving", () => {
  const queue = new DraftQueue(emptyWorkspace());
  const url = "https://x.test/" + "界".repeat(2000);
  expect(() =>
    queue.stage([
      {
        op: "projects.create",
        id: "large",
        data: {
          title: "Large",
          code: "large",
          repo: url,
          deployment: url,
          handoff: url,
        },
      },
    ]),
  ).toThrow("Change exceeds batch size");
  expect(queue.dirty).toBe(false);
  expect(queue.state.projects).toHaveLength(0);
});

it("undoes and redoes a group without changing a request already in flight", () => {
  const queue = new DraftQueue(emptyWorkspace());
  queue.stage([
    {
      op: "lists.create",
      id: "undo-list",
      data: { title: "Undo", kind: "todo" },
    },
  ]);
  queue.stage([
    {
      op: "items.create",
      id: "undo-item",
      data: { title: "Keep me", listId: "undo-list" },
    },
  ]);
  queue.stage([{ op: "items.archive", id: "undo-item", expectedRevision: 1 }]);
  queue.undo();
  expect(queue.state.items[0].archivedAt).toBeNull();
  expect(queue.operations).toHaveLength(2);
  const restored = DraftQueue.restore(queue.serialize());
  restored.redo();
  expect(restored.state.items[0].archivedAt).not.toBeNull();
  restored.undo();
  restored.undo();
  expect(restored.state.items).toHaveLength(0);
  restored.redo();
  expect(restored.state.items[0].title).toBe("Keep me");
  const flight = restored.next();
  restored.undo();
  expect(restored.next()).toEqual(flight);
  expect(restored.canUndo).toBe(false);
  restored.acknowledge();
  expect(restored.canRedo).toBe(false);
});
it("new edits clear redo and failed validation leaves history intact", () => {
  const queue = new DraftQueue(emptyWorkspace());
  queue.stage([
    { op: "lists.create", id: "l", data: { title: "First", kind: "todo" } },
  ]);
  queue.undo();
  expect(queue.dirty).toBe(false);
  expect(queue.canRedo).toBe(true);
  expect(() =>
    queue.stage([
      {
        op: "items.create",
        id: "bad",
        data: { title: "Invalid", listId: "missing" },
      },
    ]),
  ).toThrow();
  expect(queue.canRedo).toBe(true);
  queue.stage([
    { op: "lists.create", id: "new", data: { title: "New", kind: "todo" } },
  ]);
  expect(queue.canRedo).toBe(false);
});
