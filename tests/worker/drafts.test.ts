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
