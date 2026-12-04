import { expect, it } from "vitest";
import { latestDailyBrief } from "../../src/ui/lib/daily-brief";
import type { Note } from "../../src/domain/contracts";
const note = (id: string, title: string, body = "Plan for the day."): Note => ({
  id,
  title,
  body,
  section: "Daily briefs",
  checklist: [],
  position: 0,
  revision: 1,
  archivedAt: null,
});
const now = Date.parse("2026-12-04T12:00:00+08:00");
it("selects the newest generation time, not row order or unrelated note titles", () => {
  const evening = note(
    "cf-brief-evening",
    "Evening brief · 2026-12-03T19:00:00+08:00",
  );
  const morning = note(
    "cf-brief-morning",
    "Morning brief · 2026-12-04T08:00:00+08:00",
  );
  expect(
    latestDailyBrief(
      [
        evening,
        morning,
        note("other", "Morning brief · 2026-12-04T12:00:00+08:00"),
      ],
      now,
    )?.note.id,
  ).toBe(morning.id);
  expect(latestDailyBrief([morning, evening], now)?.previous).toBe(false);
});
it("ignores invalid, future, archived, empty and timezone-free briefs", () => {
  for (const candidate of [
    note("cf-brief-morning", "Morning brief · tomorrow"),
    note("cf-brief-morning", "Morning brief · 2026-12-04T13:00:00+08:00"),
    note("cf-brief-morning", "Morning brief · 2026-12-04T08:00:00"),
    note("cf-brief-morning", "Evening brief · 2026-12-04T08:00:00+08:00"),
    note("cf-brief-morning", "Morning brief · 2026-12-04T08:00:00+08:00", "  "),
    {
      ...note("cf-brief-morning", "Morning brief · 2026-12-04T08:00:00+08:00"),
      archivedAt: "2026-12-04T01:00:00Z",
    },
  ])
    expect(latestDailyBrief([candidate], now)).toBeUndefined();
});
it("labels old brief content as previous instead of current", () => {
  expect(
    latestDailyBrief(
      [note("cf-brief-evening", "Evening brief · 2026-12-02T19:00:00+08:00")],
      now,
    )?.previous,
  ).toBe(true);
});
