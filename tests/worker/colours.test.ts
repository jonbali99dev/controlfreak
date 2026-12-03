import { expect, it } from "vitest";
import {
  HEADER_COLOURS,
  contrastRatio,
  foregroundFor,
} from "../../src/domain/colours";
import { applyOperations } from "../../src/domain/lists";
import { emptyWorkspace } from "../../src/domain/selectors";
it("offers exactly 32 distinct colours with readable text on every swatch", () => {
  expect(HEADER_COLOURS).toHaveLength(32);
  expect(new Set(HEADER_COLOURS.map((colour) => colour.value)).size).toBe(32);
  for (const colour of HEADER_COLOURS)
    expect(
      contrastRatio(colour.value, foregroundFor(colour.value)),
    ).toBeGreaterThanOrEqual(4.5);
  expect(
    new Set(HEADER_COLOURS.map((colour) => foregroundFor(colour.value))).size,
  ).toBe(2);
});
it("persists list and project colours, allows removal, and rejects non-palette values", () => {
  const actor = { id: "owner", scopes: ["workspace:write" as const] };
  let state = applyOperations(emptyWorkspace(), actor, {
    version: 1,
    operations: [
      {
        op: "projects.create",
        id: "p",
        data: {
          title: "Project",
          code: "proj",
          color: HEADER_COLOURS[0].value,
        },
      },
      {
        op: "lists.create",
        id: "l",
        data: { title: "List", kind: "todo", color: HEADER_COLOURS[31].value },
      },
    ],
  });
  expect(state.projects[0].color).toBe(HEADER_COLOURS[0].value);
  expect(state.lists[0].color).toBe(HEADER_COLOURS[31].value);
  expect(() =>
    applyOperations(state, actor, {
      version: 1,
      operations: [
        {
          op: "lists.update",
          id: "l",
          expectedRevision: 1,
          data: { color: "red;display:none" },
        },
      ],
    }),
  ).toThrow("INVALID_BATCH");
  state = applyOperations(state, actor, {
    version: 1,
    operations: [
      {
        op: "lists.update",
        id: "l",
        expectedRevision: 1,
        data: { color: null },
      },
    ],
  });
  expect(state.lists[0].color).toBeNull();
});
