import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import {
  BRIEF_AI_MODEL,
  BRIEF_SECTION,
  formatBriefTimestamp,
  generateAndSaveBrief,
} from "../../src/worker/brief";
import { applyBatch, readWorkspace } from "../../src/worker/service";
import { latestDailyBrief } from "../../src/ui/lib/daily-brief";

let runtime: Miniflare;
let db: D1Database;
const actor = { id: "owner", scopes: ["workspace:write" as const] };

beforeAll(async () => {
  runtime = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response("ok"); } }',
    d1Databases: ["DB"],
  });
  db = (await runtime.getD1Database("DB")) as unknown as D1Database;
  await db.exec(
    (
      await Promise.all(
        ["0001_lists", "0005_notes"].map((name) =>
          readFile(`migrations/${name}.sql`, "utf8"),
        ),
      )
    )
      .join(" ")
      .split("\n")
      .filter((line) => !line.startsWith("--"))
      .join(" "),
  );
  await applyBatch(
    db,
    actor,
    {
      version: 1,
      operations: [
        {
          op: "lists.create",
          id: "list-visa",
          data: { title: "Visa Aus", kind: "todo" },
        },
        {
          op: "items.create",
          id: "item-visa",
          data: {
            listId: "list-visa",
            title: "Apply for visa",
            dueDate: "2026-12-18",
            urgent: true,
          },
        },
      ],
    },
    "seed-brief-ai",
  );
});

afterAll(async () => runtime?.dispose());

it("creates, updates, and restores the daily brief note using Workers AI and satisfies latestDailyBrief", async () => {
  const aiRun = vi.fn().mockResolvedValue({
    response:
      "Saturday, 26 December — Morning brief\n\nPriority: Apply for visa (Visa Aus, overdue from 18 Dec, urgent).",
  });
  const now1 = Date.parse("2026-12-26T06:00:12+08:00");

  // 1. Create when absent
  const created = await generateAndSaveBrief(
    { DB: db, AI: { run: aiRun } },
    "morning",
    now1,
  );
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  expect(created.source).toBe("workers-ai");
  expect(created.model).toBe(BRIEF_AI_MODEL);
  expect(created.title).toBe("Morning brief · 2026-12-26T06:00:12+08:00");
  expect(aiRun).toHaveBeenCalledWith(
    BRIEF_AI_MODEL,
    expect.objectContaining({
      messages: expect.arrayContaining([
        expect.objectContaining({ role: "system" }),
        expect.objectContaining({ role: "user" }),
      ]),
    }),
  );

  let state = await readWorkspace(db);
  const picked = latestDailyBrief(state.notes, now1 + 1000);
  expect(picked?.note.id).toBe("cf-brief-morning");
  expect(picked?.previous).toBe(false);

  // 2. Update when active
  const now2 = Date.parse("2026-12-26T06:05:00+08:00");
  const updated = await generateAndSaveBrief(
    { DB: db, AI: { run: aiRun } },
    "morning",
    now2,
  );
  expect(updated.ok).toBe(true);
  state = await readWorkspace(db);
  const noteAfterUpdate = state.notes.find((n) => n.id === "cf-brief-morning")!;
  expect(noteAfterUpdate.revision).toBe(2);
  expect(noteAfterUpdate.section).toBe(BRIEF_SECTION);
  expect(noteAfterUpdate.title).toBe(
    `Morning brief · ${formatBriefTimestamp(now2)}`,
  );

  // 3. Restore and update when archived
  await applyBatch(
    db,
    actor,
    {
      version: 1,
      operations: [
        { op: "notes.archive", id: "cf-brief-morning", expectedRevision: 2 },
      ],
    },
    "archive-morning-brief",
  );
  const now3 = Date.parse("2026-12-26T06:10:00+08:00");
  const restored = await generateAndSaveBrief(
    { DB: db, AI: { run: aiRun } },
    "morning",
    now3,
  );
  expect(restored.ok).toBe(true);
  state = await readWorkspace(db);
  const noteAfterRestore = state.notes.find((n) => n.id === "cf-brief-morning")!;
  expect(noteAfterRestore.archivedAt).toBeNull();
  expect(noteAfterRestore.revision).toBe(5);
});

it("falls back cleanly to a deterministic plain-text brief if Workers AI throws", async () => {
  const aiRun = vi.fn().mockRejectedValue(new Error("upstream 503"));
  const now = Date.parse("2026-12-26T19:00:05+08:00");

  const result = await generateAndSaveBrief(
    { DB: db, AI: { run: aiRun } },
    "evening",
    now,
  );
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.source).toBe("fallback");
  expect(result.body).toContain("Apply for visa");
  expect(result.body).toContain("Visa Aus");
});

it("refuses to overwrite an unrelated note occupying a brief ID", async () => {
  const stateBefore = await readWorkspace(db);
  const existingEvening = stateBefore.notes.find(
    (n) => n.id === "cf-brief-evening",
  )!;
  await applyBatch(
    db,
    actor,
    {
      version: 1,
      operations: [
        {
          op: "notes.update",
          id: "cf-brief-evening",
          expectedRevision: existingEvening.revision,
          data: {
            title: "Personal journal",
            section: "Private",
            body: "Do not overwrite me.",
          },
        },
      ],
    },
    "repurpose-evening-note",
  );

  const aiRun = vi.fn().mockResolvedValue({ response: "Should not be called" });
  const result = await generateAndSaveBrief(
    { DB: db, AI: { run: aiRun } },
    "evening",
    Date.parse("2026-12-26T19:05:00+08:00"),
  );
  expect(result).toEqual({
    ok: false,
    code: "UNRELATED_NOTE",
    noteId: "cf-brief-evening",
  });
  expect(aiRun).not.toHaveBeenCalled();

  const stateAfter = await readWorkspace(db);
  const preserved = stateAfter.notes.find((n) => n.id === "cf-brief-evening")!;
  expect(preserved.body).toBe("Do not overwrite me.");
});
