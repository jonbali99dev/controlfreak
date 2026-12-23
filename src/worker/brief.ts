import type { Workspace } from "../domain/contracts";
import { appToday } from "../domain/day";
import { visibleItems } from "../domain/selectors";

export type BriefPeriod = "morning" | "evening";

// 06:00 and 19:00 Bali time (Asia/Makassar, UTC+8) in UTC.
export const MORNING_BRIEF_CRON = "0 22 * * *";
export const EVENING_BRIEF_CRON = "0 11 * * *";

const BRIEF_NOTE_IDS = new Set(["cf-brief-morning", "cf-brief-evening"]);

export type BriefSummaryCounts = {
  day: string;
  overdue: number;
  dueToday: number;
  urgent: number;
  activeTasks: number;
  pinnedNotes: number;
  activeNotes: number;
  openChecklistItems: number;
};

export type ScheduledBriefPayload = {
  period: BriefPeriod;
  day: string;
  title: string;
  body: string;
  tag: string;
  counts: BriefSummaryCounts;
};

const plural = (
  count: number,
  singular: string,
  pluralForm = `${singular}s`,
) => `${count} ${count === 1 ? singular : pluralForm}`;

export function briefPeriodForCron(cron: string): BriefPeriod | null {
  if (cron === MORNING_BRIEF_CRON) return "morning";
  if (cron === EVENING_BRIEF_CRON) return "evening";
  return null;
}

export function summarizeWorkspaceForBrief(
  state: Workspace,
  now = Date.now(),
): BriefSummaryCounts {
  const day = appToday(new Date(now));
  const todoListIds = new Set(
    state.lists.filter((list) => list.kind === "todo").map((list) => list.id),
  );
  const openTasks = visibleItems(state).filter(
    (item) => !item.completed && todoListIds.has(item.listId),
  );

  let overdue = 0;
  let dueToday = 0;
  let urgent = 0;
  for (const item of openTasks) {
    if (item.dueDate) {
      if (item.dueDate < day) overdue++;
      else if (item.dueDate === day) dueToday++;
    }
    if (item.urgent) urgent++;
  }

  const notes = (state.notes ?? []).filter(
    (note) => !note.archivedAt && !BRIEF_NOTE_IDS.has(note.id),
  );
  let pinnedNotes = 0;
  let openChecklistItems = 0;
  for (const note of notes) {
    if (note.section.trim().toLowerCase() === "pinned") pinnedNotes++;
    for (const entry of note.checklist ?? []) {
      if (!entry.checked) openChecklistItems++;
    }
  }

  return {
    day,
    overdue,
    dueToday,
    urgent,
    activeTasks: openTasks.length,
    pinnedNotes,
    activeNotes: notes.length,
    openChecklistItems,
  };
}

export function buildScheduledBrief(
  state: Workspace,
  period: BriefPeriod,
  now = Date.now(),
): ScheduledBriefPayload {
  const counts = summarizeWorkspaceForBrief(state, now);
  const title =
    period === "morning"
      ? "controlfreak · Morning brief"
      : "controlfreak · Evening brief";
  const tag = `controlfreak-${period}-brief`;

  const primary: string[] = [];
  if (counts.overdue > 0) primary.push(`${counts.overdue} overdue`);
  if (counts.dueToday > 0) primary.push(`${counts.dueToday} due today`);
  if (counts.urgent > 0) primary.push(`${counts.urgent} urgent`);

  const secondary: string[] = [];
  if (counts.activeTasks > 0)
    secondary.push(plural(counts.activeTasks, "active task"));
  if (counts.pinnedNotes > 0)
    secondary.push(plural(counts.pinnedNotes, "pinned note"));
  else if (counts.activeNotes > 0)
    secondary.push(plural(counts.activeNotes, "active note"));
  if (counts.openChecklistItems > 0)
    secondary.push(plural(counts.openChecklistItems, "checklist item"));

  let body: string;
  if (period === "morning") {
    if (!primary.length) {
      body = secondary.length
        ? `Day ahead: clear of due/urgent items. ${secondary.join(", ")}.`
        : "Day ahead: all clear — no open tasks or active notes.";
    } else {
      body = secondary.length
        ? `Day ahead: ${primary.join(", ")} (${secondary.join(", ")}).`
        : `Day ahead: ${primary.join(", ")}.`;
    }
  } else {
    if (!primary.length) {
      body = secondary.length
        ? `Wrap-up: clear of overdue/today items. ${secondary.join(", ")} remaining.`
        : "Wrap-up: all clear — no open tasks or active notes remaining.";
    } else {
      body = secondary.length
        ? `Wrap-up: ${primary.join(", ")} remaining (${secondary.join(", ")}).`
        : `Wrap-up: ${primary.join(", ")} remaining.`;
    }
  }

  return {
    period,
    day: counts.day,
    title,
    body: body.slice(0, 180),
    tag,
    counts,
  };
}
