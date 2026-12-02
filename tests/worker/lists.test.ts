import { describe, it, expect } from "vitest";
import {
  applyOperations,
  emptyWorkspace,
  groupsDates,
  visibleItems,
} from "../../src/domain/lists";
import type { Actor, ActionBatch, Workspace } from "../../src/domain/contracts";
const actor: Actor = {
  id: "owner@example.test",
  scopes: ["workspace:read", "workspace:write"],
};
const run = (state: Workspace, operations: ActionBatch["operations"]) =>
  applyOperations(state, actor, { version: 1, operations });
describe("list domain", () => {
  it("groupsDatesAtSydneyMidnight", () => {
    expect(groupsDates("2026-12-02", "2026-12-02T13:00:00Z")).toBe("Overdue");
    expect(groupsDates("2026-12-03", "2026-12-02T13:00:00Z")).toBe("Today");
    expect(groupsDates("2026-12-04", "2026-12-02T13:00:00Z")).toBe("Upcoming");
    expect(groupsDates(null, "2026-12-02T13:00:00Z")).toBe("Unscheduled");
  });
  it("restoresArchivedParentWithoutDuplicatingItems", () => {
    let state = run(emptyWorkspace(), [
      {
        op: "lists.create",
        id: "parent",
        data: { title: "Home", kind: "todo" },
      },
      {
        op: "lists.create",
        id: "child",
        data: { title: "Calls", kind: "todo", parentId: "parent" },
      },
      {
        op: "items.create",
        id: "task",
        data: { title: "Call", listId: "child", dueDate: "2026-12-03" },
      },
    ]);
    state = run(state, [
      { op: "lists.archive", id: "parent", expectedRevision: 1 },
    ]);
    expect(visibleItems(state)).toHaveLength(0);
    state = run(state, [
      { op: "lists.restore", id: "parent", expectedRevision: 2 },
    ]);
    expect(visibleItems(state).map((x) => x.id)).toEqual(["task"]);
  });
  it("rejects cycles, deeper sublists and cross-kind moves without changing the original", () => {
    const state = run(emptyWorkspace(), [
      { op: "lists.create", id: "a", data: { title: "A", kind: "todo" } },
      {
        op: "lists.create",
        id: "b",
        data: { title: "B", kind: "todo", parentId: "a" },
      },
      {
        op: "lists.create",
        id: "shop",
        data: { title: "Food", kind: "shopping" },
      },
      { op: "items.create", id: "t", data: { title: "Task", listId: "a" } },
    ]);
    expect(() =>
      run(state, [
        {
          op: "lists.update",
          id: "a",
          expectedRevision: 1,
          data: { parentId: "b" },
        },
      ]),
    ).toThrow();
    expect(() =>
      run(state, [
        {
          op: "lists.create",
          id: "c",
          data: { title: "C", kind: "todo", parentId: "b" },
        },
      ]),
    ).toThrow();
    expect(() =>
      run(state, [
        {
          op: "items.update",
          id: "t",
          expectedRevision: 1,
          data: { listId: "shop" },
        },
      ]),
    ).toThrow();
    expect(state.lists[0].parentId).toBeNull();
  });
  it("completion and move update the same master record", () => {
    let state = run(emptyWorkspace(), [
      { op: "lists.create", id: "a", data: { title: "A", kind: "todo" } },
      { op: "lists.create", id: "b", data: { title: "B", kind: "todo" } },
      {
        op: "items.create",
        id: "t",
        data: { title: "Task", listId: "a", dueDate: "2026-12-03" },
      },
    ]);
    state = run(state, [
      {
        op: "items.update",
        id: "t",
        expectedRevision: 1,
        data: { listId: "b", completed: true },
      },
    ]);
    expect(visibleItems(state)).toHaveLength(1);
    expect(state.items[0]).toMatchObject({
      listId: "b",
      completed: true,
      revision: 2,
    });
    expect(() =>
      run(state, [
        {
          op: "items.update",
          id: "t",
          expectedRevision: 1,
          data: { title: "Stale" },
        },
      ]),
    ).toThrow("REVISION_CONFLICT");
  });
  it("rejects malformed dates, unsafe links, unknown fields and unconfirmed chat matches", () => {
    const state = run(emptyWorkspace(), [
      {
        op: "projects.create",
        id: "p",
        data: { title: "Control", code: "ctrl" },
      },
    ]);
    for (const data of [
      { title: "Bad", repo: "javascript:alert(1)", code: "x" },
      { title: "Bad", code: "x", unknown: true },
    ])
      expect(() =>
        run(state, [{ op: "projects.create", id: "q", data }]),
      ).toThrow();
    expect(() =>
      run(state, [
        {
          op: "chats.create",
          id: "c",
          data: {
            title: "ctrl_Test",
            url: "https://chatgpt.com/c/123",
            projectId: "p",
          },
        },
      ]),
    ).toThrow();
    expect(() =>
      run(state, [
        {
          op: "chats.create",
          id: "c",
          data: {
            title: "ctrl_Test",
            url: "https://evil.test/chatgpt.com",
            projectId: "p",
            confirmed: true,
          },
        },
      ]),
    ).toThrow();
    const withList = run(state, [
      { op: "lists.create", id: "a", data: { title: "A", kind: "todo" } },
    ]);
    expect(() =>
      run(withList, [
        {
          op: "items.create",
          id: "t",
          data: { title: "Bad", listId: "a", dueDate: "2026-02-30" },
        },
      ]),
    ).toThrow();
  });
});

it("rejects a chat link to an archived project", () => {
  const state = run(emptyWorkspace(), [
    {
      op: "projects.create",
      id: "archived",
      data: { title: "Archived", code: "old" },
    },
    { op: "projects.archive", id: "archived", expectedRevision: 1 },
  ]);
  expect(() =>
    run(state, [
      {
        op: "chats.create",
        id: "lost-chat",
        data: {
          title: "old_Notes",
          url: "https://chatgpt.com/c/synthetic",
          projectId: "archived",
          confirmed: true,
        },
      },
    ]),
  ).toThrow("ARCHIVED_DESTINATION");
});

it("aggregates due counts once for parent lists and hides archived ancestors", async () => {
  const { dueCounts } = await import("../../src/domain/selectors");
  const state = run(emptyWorkspace(), [
    {
      op: "lists.create",
      id: "counts-parent",
      data: { title: "Parent", kind: "todo" },
    },
    {
      op: "lists.create",
      id: "counts-child",
      data: { title: "Child", kind: "todo", parentId: "counts-parent" },
    },
    {
      op: "items.create",
      id: "counts-a",
      data: { title: "Due", listId: "counts-child", dueDate: "2026-12-02" },
    },
    {
      op: "items.create",
      id: "counts-b",
      data: {
        title: "Done",
        listId: "counts-parent",
        dueDate: "2026-12-03",
        completed: true,
      },
    },
    {
      op: "items.create",
      id: "counts-c",
      data: { title: "Later", listId: "counts-parent", dueDate: "2026-12-04" },
    },
  ]);
  const counts = dueCounts(state, "2026-12-03");
  expect(counts.all).toBe(1);
  expect(counts.byList.get("counts-parent")).toBe(1);
  expect(counts.byList.get("counts-child")).toBe(1);
  const archived = run(state, [
    { op: "lists.archive", id: "counts-parent", expectedRevision: 1 },
  ]);
  expect(dueCounts(archived, "2026-12-03").all).toBe(0);
});
