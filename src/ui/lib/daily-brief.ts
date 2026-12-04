import type { Note } from "../../domain/contracts";
export type DailyBrief = {
  note: Note;
  period: "Morning" | "Evening";
  generatedAt: number;
  previous: boolean;
};
export function latestDailyBrief(
  notes: Note[],
  now = Date.now(),
): DailyBrief | undefined {
  return notes
    .flatMap((note): DailyBrief[] => {
      const period =
        note.id === "cf-brief-morning"
          ? "Morning"
          : note.id === "cf-brief-evening"
            ? "Evening"
            : null;
      if (!period || note.archivedAt || !note.body.trim()) return [];
      const prefix = `${period} brief · `;
      if (!note.title.startsWith(prefix)) return [];
      const timestamp = note.title.slice(prefix.length);
      if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
          timestamp,
        )
      )
        return [];
      const generatedAt = Date.parse(timestamp);
      if (!Number.isFinite(generatedAt) || generatedAt > now + 5 * 60_000)
        return [];
      return [
        {
          note,
          period,
          generatedAt,
          previous: now - generatedAt > 18 * 60 * 60_000,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.generatedAt - a.generatedAt || a.note.id.localeCompare(b.note.id),
    )[0];
}
